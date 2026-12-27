<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/axvi-agent-dark.png">
    <img src="docs/assets/axvi-agent-light.png" width="420" alt="AXVI Agent — Axiom × Visual Intelligence">
  </picture>
</h1>

<p align="center"><b>Reasoning Beyond Conversation.</b> · 액스비 에이전트</p>

<p align="center">
  <a href="https://axvi.app"><b>axvi.app</b></a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="#local-setup">Local setup</a> ·
  <a href="docs/DEV_HISTORY.md">Development history</a>
</p>

AXVI Agent is a chat application that combines Gemini and OpenAI with source previews and interactive scientific visuals. Ask about a research announcement, explore a function by changing its parameters, or attach a document and ask about its contents.

The home screen is open to everyone. Asking a question needs a Google or Kakao sign-in, and accounts have a daily limit per model family.

## Try these questions

| Try asking | What you can explore |
| --- | --- |
| “Does switching to decaf actually help you sleep better?” | Compare what the sources say and open any numbered citation. |
| “Show how a basketball shot changes when I adjust its launch angle.” | Move a slider, press ▶ and watch the trajectory. |
| “Is there a pharmacy open near Gangnam Station right now?” | A card with opening hours computed from official data, and numbered pins on a map. |
| Attach a PDF and ask “What are the main findings and limitations?” | Discuss a document in the same conversation. PDF and HWP/HWPX are among the supported formats. |

- **Two providers, one chat**: Gemini Helium / 3.8 Flash and GPT-6 luna (default) / GPT-5.6 luna, switchable per conversation.
- **Grounded answers**: web search decided per turn, with clickable `[N]` citations. Questions about recent research look at papers from the last 24 months and check the web. Previews open in a sheet on touch devices and a popover on desktop.
- **Answers as cards**: drugs, pharmacies, hospitals, vets, laws, papers, movies and weather from public data and official APIs.
- **Computed visuals**: function graphs (zoomable, with key points, definite integrals and normal-distribution probabilities), physics diagrams with playback, biology simulations, molecules, crystal and protein structures, sky maps — values come from code, not from the model.
- **Reads what you give it**: images, PDFs (including download links), video, YouTube, Office files, HWP/HWPX. Answers can be read aloud.

The full catalog is in the [feature guides](docs/guide/README.md).

## How it works

A conversation about coffee can start with “Why does coffee keep me awake?” and turn into “Can you check whether switching to decaf helps people sleep better?” AXVI uses the question and recent conversation to decide what evidence to look for.

```mermaid
flowchart LR
    A["Question + conversation context"] --> B["LangGraph.js<br/>Classify the request"]
    B -->|"Explain a concept"| D["Gemini or OpenAI<br/>Compose the answer"]
    B -->|"Check a claim"| C["Search for supporting sources"]
    B -->|"Find relevant papers"| P["Query a literature database"]
    C --> D
    P --> D
    D --> E["Next.js chat<br/>Stream and render the response"]
```

- **Explain a concept.** “Why does coffee keep me awake?” can take a direct answer path.
- **Check a claim.** “Can you check whether switching to decaf helps people sleep better?” calls for external evidence. When the answer cites sources, you can open them from the chat.
- **Find relevant papers.** “Find human studies that measured how caffeine timing affects sleep” can route to a literature database and show matching papers as cards.

For an example measured in the app, see the [research routing case study](docs/plans/search/PLAN_RESEARCH_SEARCH_261215.md).

The same pipeline handles other requests, including public-data cards and interactive scientific visuals. Next.js renders the response, and Supabase handles sign-in and conversation history. [Architecture and request flows](docs/guide/REF_Architecture.md)

| Find out about | Read |
| --- | --- |
| Search decisions and source selection | [Search routing](docs/guide/REF_SearchRouting.md) |
| Google and Kakao sign-in, member-only access and limits | [Authentication](docs/guide/REF_Auth.md) |
| Security boundaries, logging and dependency checks | [Security](docs/guide/REF_Security.md) |
| Deployment, CI and operations notes | [CI/CD](docs/guide/REF_CICD.md) |
| Name, colors and logo | [Brand](docs/guide/REF_Brand.md) |
| Plans by topic and their status | [Plan index](docs/plans/PLAN_INDEX.md) |

## Local setup

Use a Node.js version allowed by [package.json](package.json). Set up a Supabase project by running the SQL files in the order given in the [database guide](docs/guide/db/README.md) — some of them must exist before the app is deployed — then fill in the variables described in [.env.example](.env.example).

```bash
cp .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000`. `npm test` runs the regression harnesses without network access or secrets. For the full verification gates and the low-memory workflow, see the [test guide](tests/README.md) and the [CI/CD reference](docs/guide/REF_CICD.md).

## Deployment

Deployed on Vercel at [axvi.app](https://axvi.app) (project `chat-agent`, region icn1). Work happens on `dev`: a push to `dev` builds a Preview, and a pull request from `dev` to `main` deploys Production on merge once the required check `verify` passes.

<details>
<summary>Tech stack</summary>

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Next.js 16 App Router, TypeScript, Tailwind CSS, Framer Motion |
| Markdown | react-markdown, remark-gfm, remark-math + rehype-katex |
| Visualization | ApexCharts, smiles-drawer, NGL Viewer, SVG (physics, biology simulation, math graphs), Canvas (sky map), astronomy-engine, Kakao Maps |
| Backend | Next.js Route Handlers on Vercel, LangGraph.js, LangChain |
| AI | Google GenAI SDK, OpenAI Responses API |
| Observability | Per-turn `[turn]` log + turn ID, LangSmith (off unless `CHAT_TRACING=true`, sanitized) |
| Data | Supabase (PostgreSQL + Storage) → [REF_DB](docs/guide/REF_DB.md) |

</details>

<details>
<summary>Project structure</summary>

```
├── app/
│   ├── page.tsx, layout.tsx, c/[sessionId]/ # home and conversation addresses
│   ├── icon.png, opengraph-image.jpg, manifest.ts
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
├── lib/                # pure calculation for renderers (physics, biosim, crystal, constellation, polymer, mathplot, geo), PubChem, Supabase client
├── utils/              # astronomy math, math normalization, streaming markdown
├── services/           # client API layer
├── tests/              # regression harnesses (npm test); manual/ holds live-provider probes
├── docs/               # guides (REF_*), plans by topic (PLAN_*), dated work logs (DEV_YYMMDD), test cases, DB schema
└── data/               # theater branches and coordinates, bright-star table
```

</details>

## License

No open-source license is included. You may view the code on GitHub, but no other rights are granted.

Third-party components keep their own licenses:

| Component | License | Notice |
| --- | --- | --- |
| npm dependencies | Per package | [package.json](package.json) |
| ApexCharts 4.7.0 (last MIT release) | MIT | [apexcharts-4.7.0.txt](public/licenses/apexcharts-4.7.0.txt) |
| Star table `data/bright-stars.json` (from [d3-celestial](https://github.com/ofrohn/d3-celestial)) | BSD-3-Clause | [bright-stars.LICENSE](data/bright-stars.LICENSE) |

The repository, Vercel and Supabase projects keep the former name `chat-agent` as identifiers ([Brand](docs/guide/REF_Brand.md)).
