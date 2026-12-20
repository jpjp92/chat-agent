# AXVI Agent

**AXVI Agent (액스비 에이전트)** — *Axiom × Visual Intelligence*
> Reasoning Beyond Conversation.

A multi-provider AI agent built on Gemini and OpenAI. A LangGraph.js agent routes each message to web search, public-data tools, or one of 16 interactive renderers, and streams the answer back with numbered citations. Scientific answers come with computed, interactive visuals — function graphs with sliders, physics diagrams, neuron and population-genetics simulations, crystal and protein structures, molecules and sky maps.

- **Two providers, one chat**: Gemini 3.8 / 3.6 Flash and GPT-6 luna / GPT-5.6 luna, switchable per conversation
- **Grounded answers**: web search with clickable `[N]` citations, decided per turn by a tiered search policy
- **Reads what you give it**: images, PDFs (including download links), video, YouTube, Office files, HWP/HWPX
- **Answers as cards**: drugs, pharmacies, hospitals, vets, laws, papers, movies, weather, chemistry, 3D proteins, charts and more
- **Read aloud**: streaming TTS for members

| | |
| --- | --- |
| Official name | AXVI Agent · 액스비 에이전트 (short: AXVI) |
| Package | `axvi-agent` 0.1.0 |
| Former name | Chat-Agent — the GitHub repository (`chat-agent`), Vercel and Supabase projects, environment variables and storage keys keep their original identifiers |

Naming, colors and logo usage: [REF_Brand](docs/guide/REF_Brand.md)

---

## Contents

1. [Features](#1-features)
2. [Architecture](#2-architecture)
3. [Tech Stack](#3-tech-stack)
4. [Getting Started](#4-getting-started)
5. [Project Structure](#5-project-structure)
6. [Documentation](#6-documentation)
7. [Operations](#7-operations)
8. [License](#8-license)

---

## 1. Features

### 1-1. Conversation & Accounts

| Feature | Description |
| --- | --- |
| Guest or member | Start instantly as a guest (limited messages). Sign in for full limits, TTS, and the paid Gemini key |
| Sign-in | Google (in-app popup) and Kakao. A guest's conversations carry over to the new account → [REF_Auth](docs/guide/REF_Auth.md) |
| History | Sessions and messages stored in Supabase, auto-titled, loaded 30 at a time in the sidebar |
| Waiting state | A Thinking Orb with the current step ("문서를 분석하고 있어요…") until the first token arrives |
| Languages | Korean, English, Spanish, French |

### 1-2. AI

| Feature | Description |
| --- | --- |
| Models | **Gemini 3.6 Flash (default)**, Gemini 3.8 Flash, GPT-6 luna, GPT-5.6 luna. Gemini 3.7 (retiring 2027-01-28) is sent to 3.8. Older models (Gemini 3.5 / 2.5, GPT-5.4 mini) are hidden from the picker (2026-11-13) — a saved selection moves to a current model, and the server still accepts them (2.5 is used internally for routing and fallback) |
| Intent routing | A fast router model plus rule-based guards picks the path: web answer, tool card, renderer, or document Q&A |
| Web search | Turned on or off per turn by declared priority tiers — e.g. an explicit "search this" beats "the attached document already answers it" → [REF_SearchRouting](docs/guide/REF_SearchRouting.md) |
| Citations | Both providers' sources become clickable `[N]` markers and source chips. Unbacked `[N]` from the model is removed |
| Tools | Drug, pharmacy, hospital, vet, law, movie, paper (PubMed / arXiv) and weather lookups via function calling |
| Card follow-ups | Cards stay on screen; follow-up questions are answered from the card instead of redrawing it |
| Live facts | "Open now" for pharmacies and hospitals is computed by the server from official data, never guessed by the model |
| Documents | PDF, DOCX/PPTX/XLSX, HWP/HWPX, plus PDF download links. Follow-up questions are answered from the document → [REF_Document](docs/guide/REF_Document.md) |
| Media | Images, video, YouTube (captions or native video analysis) |
| Read aloud | Gemini 3.8 Flash Lite TTS with Gemini 3.8 Flash fallback, streamed so playback starts in about a second. Members only, 20,000 chars/day → [REF_TTS](docs/guide/REF_TTS.md) |

Routing, tool binding, model policy and streaming: [REF_Architecture](docs/guide/REF_Architecture.md)
Which intent a message should get (the rules behind the router tests and golden set): [REF_ROUTER_LABELS](docs/guide/REF_ROUTER_LABELS.md)

### 1-3. Renderers (16)

| Renderer | Shows | Data source |
| --- | --- | --- |
| 💊 Drug | Pill identification, drug info | MFDS pill DB + ConnectDI |
| 🏥 Pharmacy | Nearby pharmacies, open now, numbered pins on an inline map | Public Data Portal pharmacy API (Kakao Local search when it is down) + Kakao Maps |
| 🏨 Hospital | Hospitals, treatment hours, ER, numbered pins on an inline map | HIRA hospital + detail services (Kakao Local search when HIRA is down) + Kakao Maps |
| 🐾 Vet | Animal hospitals, numbered pins on an inline map | MOIS animal hospital service (TM → lat/lon in code) + Kakao Maps |
| ⚖️ Law | Statutes and articles | Korea Law Information Center API |
| 📄 Paper | Research papers | PubMed + CrossRef, arXiv |
| 🎬 Movie | Today's showtimes, chosen branches on an inline map | Lotte / Megabox / CGV + theater coordinate table (399/416) |
| 🌦️ Weather | Current + 5-day forecast | KMA (Korea), OpenWeather (global) |
| 🧪 Chemistry | 2D molecule structures, checked against PubChem before drawing (cached in the browser); polymers drawn as a bracketed repeat unit | smiles-drawer + PubChem |
| 💎 Crystal | Ideal cubic crystal structures — perovskite, rock salt, CsCl, fcc, bcc; coordinates, coordination and Z computed in code | NGL Viewer + `lib/crystal` |
| 🧬 Biology | 3D protein structures | NGL Viewer (PDB) |
| 🧫 Biology simulation | Interactive models of biological processes — neuron action potential (Hodgkin–Huxley), Hardy–Weinberg (incl. χ² test of observed counts), natural selection on one gene; values computed in code | SVG + `lib/biosim` |
| 📈 Math graph | Function graphs from expressions — sliders for parameters, cuts at asymptotes and jumps, π ticks; points computed in the browser (no eval) | SVG + `lib/mathplot` |
| 📐 Physics | Interactive diagrams — incline, projectile (with ▶ playback), collision, free-body (values computed in code) | SVG + `lib/physics` |
| ✨ Astronomy | Constellations and sky maps | Canvas + astronomy-engine |
| 📊 Chart | 9 chart types · source-kind labels (official / secondary) | ApexCharts |

Per-renderer schemas and test prompts: [docs/guide/](docs/guide/README.md)

### 1-4. Performance & Security

- **Lighthouse**: Performance 91 · Best Practices 100 · CLS 0.00 — JS 365 KB gzip
- **Uploads**: presigned URLs, token required, files isolated per user by Storage RLS
- **URL fetching**: SSRF protection on every server-side fetch (IP checks, DNS answers, per-redirect re-check) → [DEV_261010](docs/logs/2026/10/DEV_261010.md). Token, signed and account URLs are kept out of the shared URL cache
- **Image proxy**: allow-listed hosts (final redirect host too), format decided from the bytes (no SVG/HTML), 10 MB cap. API responses are `private, no-store` → [PLAN_SECURITY_CACHE](docs/plans/PLAN_SECURITY_CACHE_261204.md)
- **Errors**: internal messages never reach the browser. Users see a localized notice; the chat route logs codes, fixed markers and the turn ID instead of the original text. All error and result codes are listed in one place → [REF_ErrorCodes](docs/guide/REF_ErrorCodes.md)
- **Per-turn log**: one `[turn]` JSON line per request — allowlisted fields and enum values only (intent, model, search, timings, outcome, error code). No question, answer, URL, user or session ID
- **Turn ID**: a random per-turn UUID links the `[turn]` line, the LangSmith root run and the saved message rows (`chat_messages.trace_id`). It is not tied to a user or session → [PLAN_TRACE_ID_261108](docs/plans/PLAN_TRACE_ID_261108.md)
- **Stability**: stray promise rejections are fixed at the source and logged by a single process-level listener (never forwarded to another user's stream); message saves keep their order, never block the answer, and log codes only → [PLAN_STABILITY_261112](docs/plans/PLAN_STABILITY_261112.md)
- **Keys**: API key rotation with cooldown on 429 and blacklist on 401/403
- **TTS**: token required and a daily quota checked atomically before any paid call
- **Tracing (production only)**: LangSmith spans per node and model call — inputs/outputs stripped, only model, search flag, token and source counts are sent. Preview deployments send nothing; raw mode is for synthetic questions on local or `dev`-branch deployments and never runs on `main` → [PLAN_LANGSMITH_TRACING_261107](docs/plans/PLAN_LANGSMITH_TRACING_261107.md)
- **Public repository**: GitHub secret scanning and push protection are on; every `.env*` file except `.env.example` is ignored. The full git history was checked for leaked keys (2026-12-20, none) → [REF_Security §8](docs/guide/REF_Security.md)
- Open hardening items: [PLAN_HARDENING_260822](docs/plans/PLAN_HARDENING_260822.md)

---

## 2. Architecture

```mermaid
flowchart LR
    User([User]) --> Client["Client<br/>React + Next.js"]
    Client -->|"links"| Fetch["URL Fetch<br/>/api/fetch-url"]
    Client -->|"message"| Router

    subgraph API ["/api/chat"]
        Router["Semantic Router"] --> Gen["Generator<br/>Gemini · OpenAI"]
    end

    Gen <-->|"tool calls"| Tools["Tools<br/>public APIs"]
    API -.->|"SSE stream"| Client
    Client <-->|"auth · uploads"| DB[("Supabase")]
    API -->|"save messages"| DB
```

1. **Client** sends the message with history and any attachments; links are fetched first (HTML or PDF).
2. **Router** picks the intent and whether to search the web.
3. **Generator** answers with the selected model, calling tools (drug, hospital, law, weather…) when a card is needed.
4. The answer **streams back** and renders as text, citations, or a card.

Step-by-step diagrams (agent flow, URL fetch fallbacks, pill ID, DB/Storage, TTS): [REF_Architecture](docs/guide/REF_Architecture.md#요청-흐름-단계별-지도)

---

## 3. Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Next.js 16 App Router, TypeScript, Tailwind CSS, Framer Motion |
| Markdown | react-markdown, remark-gfm, remark-math + rehype-katex |
| Visualization | ApexCharts, smiles-drawer, NGL Viewer, SVG (physics, biology simulation), Canvas (sky map), astronomy-engine |
| Backend | Next.js Route Handlers on Vercel, LangGraph.js, LangChain |
| AI | Google GenAI SDK, OpenAI Responses API |
| Observability | Per-turn `[turn]` log + turn ID, LangSmith (production only, sanitized) |
| Data | Supabase (PostgreSQL + Storage) → [REF_DB](docs/guide/REF_DB.md) |

---

## 4. Getting Started

### 4-1. Environment

```bash
cp .env.example .env.local   # then fill in each value
```

Field descriptions are in [.env.example](.env.example).

### 4-2. Database

For a new Supabase project, run every file in `docs/guide/db/` in this order. All scripts are idempotent.

| # | File | Creates |
| --- | --- | --- |
| 1 | `auth-mvp-schema.sql` | `profiles`, `chat_sessions`, `chat_messages` + RLS |
| 2 | `auth-mvp-storage-buckets.sql` | Upload buckets |
| 3 | `storage-user-prefix-rls.sql` | Per-user Storage policies |
| 4 | `url-cache.sql` | URL prefetch cache |
| 5 | `mfds-pills.sql` | Pill DB, then load it with `node docs/guide/db/sync-mfds-pills.mjs` |
| 6 | `tts-quota.sql` | TTS daily quota |
| 7 | `session-activity.sql` | Sidebar order by last message (trigger + one-time backfill) |
| 8 | `aux-quota.sql` | Daily guest quota for helper routes |
| 9 | `chat-messages-trace-id.sql` | Turn ID column on messages (already in #1 for new projects) |
| 10 | `bio-icons.sql` | Biology icon bucket and metadata table |

> ⚠️ Run steps 3, 6, 8 and 9 **before** deploying the app. Without them, uploads are rejected, TTS returns 500, guest helper calls return 503 and message saves fail.

Details: [docs/guide/db/README.md](docs/guide/db/README.md)

### 4-3. Run

```bash
npm install
npm run dev      # http://localhost:3000
```

### 4-4. Verify

```bash
npm run verify   # strict typecheck (incl. harnesses) + ESLint errors + knip + harnesses
npm test         # 77 harnesses, no network or secrets needed
```

Harness list and how to add one: [tests/README.md](tests/README.md). CI runs `verify` on every push to `dev` and on pull requests; it is a required check for merging into `main`.

`verify` runs four gates in order: `typecheck:strict` (`tsconfig.strict.json`, unused locals and parameters; also covers the harnesses and manual probes, which `tsx` runs without type checks), `lint --quiet` (errors only; warnings stay visible), `lint:dead` (knip: unused files and exports, undeclared dependencies), then the harnesses. Build config (`tsconfig.json`) is unchanged, so `next build` is not affected.

---

## 5. Project Structure

```
├── app/
│   ├── page.tsx, layout.tsx
│   ├── privacy/, terms/ # legal pages
│   └── api/            # chat (SSE), fetch-url, speech, sessions, showtimes, parse-document,
│                       # create-signed-url, proxy-image, sync-drug-image, summarize-title, client-log, map-key
├── server/
│   ├── agent/          # LangGraph graph, router, generator, tools, search policy, prompts
│   ├── openai/         # OpenAI Responses adapter
│   ├── tts/            # TTS split, retry, synthesis
│   └── ...             # model registry, key rotation, SSRF guard, PDF detection
├── components/         # UI and the 16 renderers
├── src/
│   ├── hooks/          # useAuthSession, useChatSessions, useChatStream
│   └── lib/            # client model registry, loading status, error reporting
├── lib/              # pure calculation for renderers (physics, biosim, crystal, polymer, mathplot, geo), PubChem, Supabase client
├── utils/            # astronomy math, math normalization, streaming markdown
├── services/           # client API layer
├── tests/              # regression harnesses (npm test); manual/ holds live-provider probes
├── docs/               # guides, plans, dated work logs, DB schema
└── data/               # theater branch list
```

`scripts/` is git-ignored and reserved for throwaway experiments against live APIs.

---

## 6. Documentation

Start at [docs/README.md](docs/README.md). Feature references are indexed in [docs/guide/README.md](docs/guide/README.md), and the changelog is [docs/DEV_HISTORY.md](docs/DEV_HISTORY.md).

| Folder | Contents | File name |
| --- | --- | --- |
| `docs/guide/` | Feature and renderer reference | `REF_<Topic>.md` |
| `docs/plans/` | Plans, designs, analyses | `PLAN_<TOPIC>[_YYMMDD].md` |
| `docs/logs/YYYY/MM/` | Dated work logs | `DEV_YYMMDD.md` |
| `docs/guide/db/` | DB schema SQL — the single source for environment setup | — |

Dates use `YYMMDD` (e.g. `261014` = 2026-10-14). A new work log also gets a line in `DEV_HISTORY.md` and the monthly index.

---

## 7. Operations

### Deployment

Vercel project `chat-agent` (region icn1, Node 26), served at **https://axvi.app**. Work happens on `dev`: a push to `dev` builds a **Preview**, and a pull request from `dev` to `main` (required check `verify`) deploys **Production** on merge. Preview and deployment URLs require a Vercel login; only the production domains are public. Pipeline details: [REF_CICD](docs/guide/REF_CICD.md)

### Public API keys

All data.go.kr services share one account key (`PHARM_KEY`) but are approved per service, so an expired service breaks one card, not the whole app. Renew before:

| Service | Used by | Expires |
| --- | --- | --- |
| 전국 약국 정보 조회 | Pharmacy card | 2028-05-06 |
| 병원정보서비스 (`hospInfoServicev2`) | Hospital card | 2028-05-07 |
| 동물병원 조회서비스 | Vet card | 2028-05-10 |
| 의료기관별상세정보서비스 (`MadmDtlInfoService2.8`) | Hospital hours, ER | 2028-08-23 |

### Tracing

Set `CHAT_TRACING=true` and `LANGSMITH_API_KEY` to send sanitized traces (keep `LANGSMITH_TRACING=false`). On Vercel these are set for Production only, so Preview traces do not mix in. `CHAT_TRACING_RAW=true` sends raw prompts and answers to a separate project for debugging with synthetic questions — locally, or on a `dev`-branch deployment with `CHAT_TRACING_RAW_ALLOW_DEPLOYED=true`; it never runs on `main`. Turn it off afterwards. Variables: [.env.example](.env.example).

### Logs

Production builds strip `console.log/info/debug/warn`, server and client alike. Set `KEEP_LOGS=1` on Vercel and redeploy to diagnose, then remove it.

---

## 8. License

This repository has no open-source license file, so no reuse rights are granted beyond viewing it on GitHub.

Third-party packages are used as npm dependencies and stay under their own licenses (`package.json`). ApexCharts is pinned to 4.7.0, the last MIT-licensed release (5.x moved to its own dual license). The star table `data/bright-stars.json` is derived from [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3-Clause, © 2015 Olaf Frohn — notice in `data/bright-stars.LICENSE`).
