# AXVI Agent

**Reasoning Beyond Conversation.**

AXVI Agent is a chat application that combines Gemini and OpenAI with source previews and interactive scientific visuals. Ask about a research announcement, explore a function by changing its parameters, or attach a document and ask about its contents.

[Documentation](docs/README.md) · [Local setup](#local-setup) · [Development history](docs/DEV_HISTORY.md)

## Try these questions

| Try asking | What you can explore |
| --- | --- |
| “Does switching to decaf actually help you sleep better?” | Compare what the sources say and open any numbered citation. |
| “Show how a basketball shot changes when I adjust its launch angle.” | Move a slider to explore the trajectory. |
| Attach a PDF and ask “What are the main findings and limitations?” | Discuss a document in the same conversation. PDF and HWP/HWPX are among the supported formats. |

Citation previews open in a sheet on touch devices and in a popover on desktop. Scientific visuals include function graphs, physics diagrams, biology simulations, and molecular or crystal structures. See the [feature guides](docs/guide/README.md) for the full catalog.

## Local setup

Use a Node.js version allowed by [package.json](package.json). Set up a Supabase project using the [database guide](docs/guide/db/README.md), then fill in the variables described in [.env.example](.env.example).

```bash
cp .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000`. For the verification commands and the low-memory workflow, see the [test guide](tests/README.md) and [CI/CD reference](docs/guide/REF_CICD.md).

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

For an example measured in the app, see the [research routing case study](docs/plans/PLAN_RESEARCH_SEARCH_261215.md).

The same pipeline handles other requests, including public-data cards and interactive scientific visuals. Next.js renders the response, and Supabase handles sign-in and conversation history. [Architecture and request flows](docs/guide/REF_Architecture.md)

| Find out about | Read |
| --- | --- |
| Search decisions and source selection | [Search routing](docs/guide/REF_SearchRouting.md) |
| Google and Kakao sign-in and current guest behavior | [Authentication](docs/guide/REF_Auth.md) |
| Security boundaries and dependency checks | [Security](docs/guide/REF_Security.md) |
| Planned changes and their status | [Plan index](docs/plans/PLAN_INDEX.md) |

## License

This repository does not include an open-source license. Third-party dependencies retain their own licenses, including [ApexCharts 4.7.0 under MIT](public/licenses/apexcharts-4.7.0.txt).
