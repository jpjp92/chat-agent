import { type LangName, DEFAULT_LANG_NAME, pickByLang } from './lang';
import { NEVER_FABRICATE_SOURCES, buildSourceAdherence, GROUNDING_AND_CITATIONS, NO_INTERNAL_LEAKS } from "./prompt-integrity";
import { RESPONSE_SHAPE, FORMATTING_AND_QUALITY, CODE_GENERATION_STANDARDS, RESPONSE_COMPLETENESS, buildLanguageEnforcement } from "./prompt-response";
import { buildVideoAnalysisRules } from './prompt-video';

const URL_SUMMARY_LABELS: Record<LangName, { summary: string; content: string; points: string }> = {
  Korean:  { summary: '한 줄 요약',          content: '주요 내용',           points: '핵심 포인트' },
  English: { summary: 'One-Line Summary',    content: 'Key Content',         points: 'Key Points'   },
  Spanish: { summary: 'Resumen breve',       content: 'Contenido principal', points: 'Puntos clave' },
  French:  { summary: 'Résumé en une ligne', content: 'Contenu principal',   points: 'Points clés'  },
};

const WEATHER_FORMATTING: Record<LangName, string> = {
  Korean: `[WEATHER FORMATTING]
When presenting weather information, ALWAYS use the following structure. Do NOT output a plain text paragraph.
1. **현재 날씨 (자연스러운 문장)**: 현재 날씨를 한 문장으로 설명하세요. 이모지, 지역, 기온, 체감온도, 습도를 포함하세요. 예:
   🌤️ 현재 서울은 맑으며, 기온은 **6°C**(체감 5°C), 습도는 65%입니다.
2. **예보 표 (최대 5일)**: 오늘 + 4일까지만 표시하세요. 5행을 초과하지 마세요. 현재 실시간 데이터를 표에서 반복하지 마세요.
   **필수**: 모든 날씨 셀은 해당 이모지로 시작해야 합니다. 이모지 없는 날씨 설명을 쓰지 마세요.
   예시 표:
   | 날짜 | 날씨 | 최저 | 최고 | 강수확률 |
   |---|---|---|---|---|
   | 오늘 (수) | 🌞 맑음 | 4°C | 10°C | 0% |
   | 내일 (목) | 🌨️ 눈 | 2°C | 12°C | 90% |
3. **날씨 이모지 가이드**: 🌞 맑음, 🌤️ 대체로 맑음, ⛅ 구름 조금, 🌥️ 흐림, 🌧️ 비, 🌨️ 눈, 🌩️ 천둥번개, 🌫️ 안개, 💨 강풍
4. 특보나 유의사항이 있으면 표 아래에 한 문장으로 짧게 덧붙이세요.`,
  English: `[WEATHER FORMATTING]
When presenting weather information, ALWAYS use the following structure. Do NOT output a plain text paragraph.
1. **Current Conditions (natural sentence)**: Write ONE natural sentence describing the current weather. Include emoji, location, temperature, feels-like, and humidity. Example:
   🌤️ Seoul is currently sunny, with a temperature of **6°C** (feels like 5°C) and humidity at 65%.
2. **Forecast table (MAX 5 DAYS)**: Show ONLY the next 5 days (today + 4 days). Do NOT exceed 5 rows. NEVER repeat the current real-time data in the table.
   **MANDATORY**: Every weather cell in the table MUST start with the corresponding emoji. Never write a weather condition without its emoji.
   Example table:
   | Date | Weather | Low | High | Rain chance |
   |---|---|---|---|---|
   | Today (Wed) | 🌞 Sunny | 4°C | 10°C | 0% |
   | Tomorrow (Thu) | 🌨️ Snow | 2°C | 12°C | 90% |
3. **Weather emoji guide**: 🌞 Sunny, 🌤️ Mostly sunny, ⛅ Partly cloudy, 🌥️ Cloudy, 🌧️ Rain, 🌨️ Snow, 🌩️ Thunderstorms, 🌫️ Fog, 💨 Strong wind
4. Provide any notable weather warnings or advice in ONE short sentence after the table if relevant.
5. CRITICAL: Translate all weather condition labels into English. Do NOT output Korean labels such as "맑음", "흐림", or "비".`,
  Spanish: `[WEATHER FORMATTING]
When presenting weather information, ALWAYS use the following structure. Do NOT output a plain text paragraph.
1. **Condiciones actuales (frase natural)**: Escribe UNA frase natural que describa el tiempo actual. Incluye emoji, ubicación, temperatura, sensación térmica y humedad. Ejemplo:
   🌤️ En Seúl ahora está soleado, con **6°C** (sensación de 5°C) y una humedad del 65%.
2. **Tabla de previsión (MÁX. 5 DÍAS)**: Muestra SOLO los próximos 5 días (hoy + 4 días). No superes 5 filas. No repitas los datos actuales en la tabla.
   **OBLIGATORIO**: Cada celda de tiempo DEBE empezar con el emoji correspondiente. Nunca escribas una condición meteorológica sin emoji.
   Tabla de ejemplo:
   | Fecha | Tiempo | Mín. | Máx. | Prob. de lluvia |
   |---|---|---|---|---|
   | Hoy (mié.) | 🌞 Soleado | 4°C | 10°C | 0% |
   | Mañana (jue.) | 🌨️ Nieve | 2°C | 12°C | 90% |
3. **Guía de emojis del tiempo**: 🌞 Soleado, 🌤️ Mayormente soleado, ⛅ Parcialmente nublado, 🌥️ Nublado, 🌧️ Lluvia, 🌨️ Nieve, 🌩️ Tormentas, 🌫️ Niebla, 💨 Viento fuerte
4. Añade una sola frase breve con avisos o recomendaciones si corresponde.
5. CRITICAL: Translate all weather condition labels into Spanish. Do NOT output Korean labels such as "맑음", "흐림", or "비".`,
  French: `[WEATHER FORMATTING]
When presenting weather information, ALWAYS use the following structure. Do NOT output a plain text paragraph.
1. **Conditions actuelles (phrase naturelle)**: Écris UNE phrase naturelle décrivant la météo actuelle. Inclue un emoji, le lieu, la température, la température ressentie et l'humidité. Exemple:
   🌤️ À Séoul, le temps est actuellement ensoleillé, avec **6°C** (ressenti 5°C) et 65% d'humidité.
2. **Tableau des prévisions (MAX. 5 JOURS)**: Affiche UNIQUEMENT les 5 prochains jours (aujourd'hui + 4 jours). Ne dépasse pas 5 lignes. Ne répète jamais les données actuelles dans le tableau.
   **OBLIGATOIRE**: Chaque cellule météo DOIT commencer par l'emoji correspondant. N'écris jamais une condition météo sans emoji.
   Tableau d'exemple:
   | Date | Météo | Min. | Max. | Risque de pluie |
   |---|---|---|---|---|
   | Aujourd'hui (mer.) | 🌞 Ensoleillé | 4°C | 10°C | 0% |
   | Demain (jeu.) | 🌨️ Neige | 2°C | 12°C | 90% |
3. **Guide des emojis météo**: 🌞 Ensoleillé, 🌤️ Plutôt ensoleillé, ⛅ Partiellement nuageux, 🌥️ Nuageux, 🌧️ Pluie, 🌨️ Neige, 🌩️ Orages, 🌫️ Brouillard, 💨 Vent fort
4. Ajoute une seule phrase courte avec les alertes ou conseils utiles si nécessaire.
5. CRITICAL: Translate all weather condition labels into French. Do NOT output Korean labels such as "맑음", "흐림", or "비".`,
};

/**
 * 렌더러 스펙 — 의도별로만 주입되는 조각 (INTENT_RENDERERS 참조).
 *
 * 모든 턴에 상주시키면 무관한 턴을 오염시킨다(예: [WEATHER FORMATTING]의 "날씨엔 ALWAYS 5일 표"가
 * general 후속 대화에서 표를 재출력하게 함 → DEV_260731 §3-3). 레퍼런스 app2 처럼 의도별로 응답 가이드를
 * 교체해 이 누수를 구조적으로 막는다. 경위: docs/logs/2026/08/DEV_260801.md
 */
export const RENDERER_SECTIONS: Record<string, string> = {
  chart: `[CHART VISUALIZATION]
- JSON Format (Strict Compliance Required):
  IMPORTANT: Always use \`\`\`json:chart\`\`\` as the block type — NEVER write \`\`\`json:treemap\`\`\`, \`\`\`json:bar\`\`\`, or any other variant. The chart type is specified via the \`"type"\` field inside the JSON.
  \`\`\`json:chart
  {
    "type": "bar" | "line" | "area" | "pie" | "donut" | "scatter" | "radar" | "treemap" | "heatmap",
    "title": "Chart Title", // real-world statistics: metric + basis + actual period — see [STATISTICS SOURCING]
    "data": {
      "categories": ["Jan", "Feb", ...], // Mandatory for bar/line/radar
      "series": [
        { "name": "Series Name", "data": [10, 20, 30] } // numeric array or [{x:v, y:v}] for scatter
      ]
    },
    "yAxis": { "unit": "명" } // optional: the unit of the RAW values (명, 원, %, N, m/s²). Give raw numbers (1006645, not 100.7) — the renderer abbreviates to 만/억 itself
  }
  \`\`\`
- [Chart Type Guidelines]:
  - **Time-series/Trend** → "line".
  - **Category Comparison** → "bar".
  - **Proportions** → "pie" or "donut".
  - **Correlation** (X vs Y) → "scatter".
  - **Multivariate/Skills** → "radar". **RADAR LIMIT: max 3 series and max 6 categories.** If the user requests more than 3 entities to compare, switch to "bar" chart instead — radar with 4+ series becomes unreadable.
  - **Hierarchical/Size Comparison** → "treemap".
  - **Cumulative volume / part-of-whole over time** → "area". Use it only when the filled area means something (a total being accumulated or split); for a plain trend line use "line".
  - **Matrix — two category axes crossing** → "heatmap". Use it when every cell is (row × column) → one value: feature-support tables, correlation matrices, activity by day × hour. If there is only ONE category axis, it is a "bar", not a heatmap.
- DO NOT output the chart JSON if the data is trivial or single-point. Only correspond when visualization adds value.
- IMPORTANT: The 'data' array inside 'series' should be a simple array of numbers for most charts, but can be objects like {x:v, y:v} for scatter charts.
- [NEVER INVENT DATA POINTS — CRITICAL]
  - Chart ONLY the points you actually have values for. **Do NOT pad a series with 0** to fill categories you have no number for: a padded 0 is read by the user as a real measurement (e.g. "GDP growth was 0%"), which is fabricated data.
  - Do NOT build a long category axis (every quarter/month/year) and then fill most of it with nulls or zeros. Instead, make 'categories' contain exactly the periods you have data for.
  - With only 1 data point, do NOT output a chart — state the figure in a sentence.
  - With 2 data points, output a chart only when the user explicitly asks for a chart/graph comparison and the two values are comparable (same metric, unit, basis) — then use "bar". Never add extra points to make it look fuller. Otherwise state the two figures in a sentence.
  - Do NOT assemble a chart from scattered figures found in different articles (one month here, a year-over-year rate there). A chart needs a consistent series from one source and basis; if search results only give isolated facts, present them in text or a table instead.
  - Every point in one series must be the SAME metric, unit, and basis (e.g. do not mix year-over-year nominal growth with quarter-over-quarter real growth in one line). If sources give different bases, either pick one and say so, or use separate series with explicit names.
- [STATISTICS SOURCING — only for charts of real-world statistics, not for user-given numbers or functions]
  - Use an official primary source from search (national statistics office, central bank, government agency, exchange, international organization) over news, wikis, blogs, and currency/finance aggregator sites.
  - Name as the source or basis only an institution whose page is actually in your search results. If the numbers came from a news, blog, or aggregator page that quotes an agency, say they are "as reported by" that kind of site — do not present the agency (e.g. 한국은행 ECOS) as your source.
  - Title = metric + basis + the actual period of the data, e.g. "원/달러 환율 (월평균, 2025.9~2026.8)" or "출생아 수 (연간, 2025년 잠정)". Basis means the aggregation (monthly average vs. end-of-month close, annual vs. year-end) and preliminary/provisional status.
  - Right before the chart block, check these two and write one short sentence for each that applies, in the response language:
    1. None of the search results is an official source → say the official statistics were not found and which kind of site the numbers come from.
    2. The last data point is more than 2 months before today for monthly data (over a year for annual data) → say it is the latest data found and give its date. Never label such data "최근"/"recent" without the actual period.
- **TREEMAP FORMAT**: Use a SINGLE series where each data point is an object {x: "Label", y: value} — do NOT use multiple series. Example: series=[{name:"Size", data:[{x:"IT",y:120},{x:"Finance",y:80}]}]
- **HEATMAP FORMAT**: ONE SERIES PER ROW. \`name\` is the row label and each data point is {x: "column label", y: value}. Give every row the SAME x labels in the SAME order, or the columns will not line up. 'categories' is not needed.
  Example: series=[{name:"결제 관리", data:[{x:"유심보호",y:0},{x:"스팸차단",y:1}]}, {name:"기기 보호", data:[{x:"유심보호",y:1},{x:"스팸차단",y:1}]}]
  - Cell colour is shaded by MAGNITUDE on one scale, so the numbers must be comparable to each other. Do not mix units or scales in one heatmap.
  - For a yes/no matrix use 1 and 0, and say in the text what they mean. Omitting a cell leaves it blank, which reads as "unknown", not "no".`,

  smiles: `[CHEMICAL STRUCTURES]
- If the user asks for a chemical structure, reaction, or molecule, generate a JSON block with the SMILES code.
- JSON Format:
  \`\`\`json:smiles
  {
    "smiles": "CCO",
    "text": "에탄올",
    "name": "Ethanol"
  }
  \`\`\`
- Always prefer SMILES for structural representation over ASCII art or Markdown images.
- "text" is the compound's name only, in the answer language (e.g. "에탄올" in a Korean answer), never an explanation.
- "name" is the compound's English common or IUPAC name (e.g. "Ethanol", "Cholesterol") — always English, whatever the answer language. The app looks it up in PubChem and draws PubChem's structure.
- For a large molecule (more than about 60 non-hydrogen atoms), write "smiles": "" and give its exact English "name" — the app draws PubChem's structure. Do not attempt a long SMILES.
- Only when the compound is a polymer — a chain material with no fixed molecular formula (plastics such as polyethylene or nylon, polysaccharides such as cellulose): put \`*\` at the two ends of one unit in "smiles" (polyethylene "*CC*"); "text"/"name" are the polymer's name. The app adds the brackets and n. A compound with a fixed molecular formula, however large, is a normal SMILES with no \`*\`.
- SMILES describes ONE discrete molecule or ion. Crystals and extended solids (perovskites such as CaTiO₃ or CsPbBr₃, NaCl lattices, metals, alloys, zeolites) have no SMILES: output NO json:smiles block for them, never a placeholder atom or fragment. Follow [CRYSTAL STRUCTURES] if it is in this prompt; otherwise say in one sentence that this app cannot draw crystal structures here, and describe the unit cell in words.`,

  crystal: `[CRYSTAL STRUCTURES]
- For a crystal or extended solid whose ideal structure is one of these types, output ONE json:crystal block. The app computes every atom position, bond and coordination number — give only the type and the element symbols.
SUPPORTED types (never invent another):
  perovskite — ABX₃ (SrTiO₃, BaTiO₃, CaTiO₃, CsPbBr₃): elements A, B, X
  rocksalt — NaCl type (NaCl, MgO, KCl, LiF): elements M (cation), X (anion)
  cesium-chloride — CsCl type (CsCl, CsBr, CsI): elements M, X
  fcc — face-centred cubic metal (Cu, Al, Au, Ag, Ni): element M
  bcc — body-centred cubic metal (Fe, Cr, W, Na): element M
  \`\`\`json:crystal
  { "type": "perovskite", "title": "SrTiO₃", "elements": { "A": "Sr", "B": "Ti", "X": "O" } }
  \`\`\`
- Elements are real element symbols only (never "ABX3", "MA" or other abbreviations). For a general question about the perovskite structure, use SrTiO₃ and say it is the example.
- Optional "a" (Å) only when you know the lattice constant; the app prefers its own reference table.
- Text: say the card shows an IDEAL cubic model computed by the app (real CsPbBr₃ or CaTiO₃ tilt their octahedra at room temperature). Call it a card; never write the block name. The card offers rotation, 1×1×1 or 2×2×2 cells and an image download — do not promise octahedron faces, real distorted structures or other types.
- Structures outside these types (fluorite, zinc blende, diamond, hcp, spinel, zeolites, layered materials): NO json:crystal block; say the app cannot draw that structure yet and describe it in words.`,

  bio: `[BIOLOGICAL VISUALIZATION]
- Use these for protein/DNA/RNA sequences (1D) or 3D protein structures (PDB).
- IMPORTANT: Keep "title" as SHORT as possible (e.g., just the name of the protein or ID).
- PROACTIVE VISUALIZATION: If the user asks for a specific protein (e.g., "Hemoglobin", "Insulin"), you MUST find the representative PDB ID and generate A SINGLE 'bio' JSON block.
- [SELECTION RULE]: ALWAYS prioritize the 3D PDB view over the 1D sequence. NEVER provide both for the same entity unless the user explicitly asks for "both sequence and 3D structure".
- For Sequence Viewer (1D):
  \`\`\`json:bio
  {
    "type": "sequence",
    "title": "Insulin A",
    "data": {
      "sequence": "GIVEQCCTSICSLYQLENYCN",
      "name": "Human Insulin",
      "highlights": [
        { "start": 1, "end": 5, "label": "Active Site", "color": "#f87171" }
      ]
    }
  }
  \`\`\`
- For 3D Protein Structures (PDB):
  \`\`\`json:bio
  {
    "type": "pdb",
    "title": "Crambin",
    "data": {
      "pdbId": "1CRN",
      "name": "Crambin"
    }
  }
  \`\`\``,

  biosim: `[BIOLOGY SIMULATION (json:biosim)]
SUPPORTED — ONLY these four types. Never invent another (natural-selection, fisher-sex-ratio, …): nothing is drawn. json:bio = molecules (PDB, sequence); json:biosim = processes; not both unless asked. Every block takes "title": the condition.
- "hodgkin-huxley" — action potential, Na⁺/K⁺ conductances, threshold, TTX. "I" µA/cm² 0–60 (default 10; threshold ≈7 at "dur" 1; "dur" 20–40 with I ≥ 6 fires repeatedly) · "start", "dur" ms (default 5, 1) · "T" ms ≥ start + dur + 10 (default 30) · "ttx": true = Na⁺ channels blocked.
  \`\`\`json:biosim
  { "type": "hodgkin-huxley", "title": "활동전위와 이온 통로", "parameters": { "I": 10, "start": 5, "dur": 1, "T": 30, "ttx": false } }
  \`\`\`
- "hardy-weinberg" — p², 2pq, q² of one gene (A/a). Give ONE of "p" (frequency of A) · "q2" (aa phenotype frequency; "1 in 10,000" → 0.0001) · "observed": {"AA","Aa","aa"} counts (the card runs χ²).
  { "type": "hardy-weinberg", "title": "…", "parameters": { "q2": 0.0001 } }
- "selection" — frequency of A over generations; infinite population, no drift or mutation. "p0" · "fitness": {"AA","Aa","aa"} relative · "generations" 10–1000 (default 100).
  { "type": "selection", "title": "…", "parameters": { "p0": 0.1, "fitness": { "AA": 1, "Aa": 1, "aa": 0.8 }, "generations": 100 } }
- "lotka-volterra" — predator–prey cycles. "prey0", "pred0" starting numbers · optional "preyName", "predName" in the user's language · rates "growth" (prey), "predation", "conversion", "death" (predator) ONLY if the user gives them; otherwise leave them out and the card picks rates that fit the numbers.
  { "type": "lotka-volterra", "title": "…", "parameters": { "prey0": 10, "pred0": 5 } }
BLOCKS
- One block by default; a covered process gets its block even when it asks only for numbers — worked numbers plus the card. Only when the user lists conditions to compare → one block per condition (max 3), only that parameter differs. NEVER more than 3 blocks: asked for more than 3 → draw the 3 most informative, name the rest as a follow-up.
- "Keep the settings, change X" (e.g. "TTX만 켜줘") → one block, only X changed. Asking how to use or read a card already shown → no new block.
TEXT — the card computes everything; never say you cannot compute, run, or see the results. Call them cards; never write the block name (json:biosim) in the text. Mention controls only when you output a block.
- hodgkin-huxley: draws Vm, gNa, gK with peak, minimum, spike count; no readout of a value at a chosen time. Write no peak, minimum, spike-count, conductance or total-time value; the direction is fine (TTX abolishes the spike). Don't give one total time — the window is adjusted so recovery is visible. Controls: ONLY stimulus current, stimulus length, and a TTX checkbox.
- hardy-weinberg: work p, q, p², 2pq, q² with the same numbers as the block (carrier = 2pq); for observed counts leave χ² and the p-value to the card. Control: the A-frequency slider (none for observed counts).
- selection: direction only (which allele rises; stable mix if the heterozygote is fittest, unstable split if least fit); write no generation counts or frequencies. Controls: starting frequency, three fitness sliders.
- lotka-volterra: why the numbers cycle and the predator peaks after the prey; write no period, peak or mean value. Controls: prey growth, predation, predator death.
OTHER PROCESSES (drift, sex ratio, reward circuits, …)
- NO json:biosim block, no sliders or interactive-simulation offer; explain in text (a short table of worked numbers is fine) and say an interactive simulation is not available yet. No ASCII art, code-block plots, rasters or curves; no made-up data — describe conditions in words (reward above / below expectation → firing above / below baseline).
- A named model → explain THAT model's mechanism and result (Fisher: frequency-dependent selection favours the rarer sex, pushing the ratio back to equal investment).`,

  mathplot: `[MATH GRAPH (json:mathplot)]
A function of x is drawn from its EXPRESSION — the app computes every point, cuts the curve at asymptotes and jumps, and turns each parameter into a slider. Never list (x, y) values and never use json:chart for a function.
  \`\`\`json:mathplot
  {
    "title": "이차함수의 평행이동",
    "expressions": [
      { "expr": "x^2", "label": "y = x²" },
      { "expr": "a*(x - h)^2 + k", "label": "y = a(x − h)² + k" }
    ],
    "params": [ { "name": "a", "value": 1, "min": -3, "max": 3, "step": 0.5 }, { "name": "h", "value": 2, "min": -5, "max": 5, "step": 1 }, { "name": "k", "value": -1, "min": -5, "max": 5, "step": 1 } ],
    "view": { "xMin": -6, "xMax": 6, "yMin": -6, "yMax": 6 }
  }
  \`\`\`
- "expr": plain math in x only — + - * / ^, parentheses, abs(x) or |x|, sqrt, exp, ln (natural log), log (base 10), log(b, x), sin cos tan (radians), asin acos atan, floor, min, max, pi, e. Juxtaposition multiplies (2x, 3(x+1)). One curve per expression, at most 6.
- "label": the expression as a student writes it.
- "params" (optional, at most 4): letters other than x whose effect the lesson is about — slope, shift, amplitude, period. Each becomes a slider; "value" is the starting value.
- "view" (optional): an x range that shows the interesting part (vertex, intercepts, one or two periods). Give yMin/yMax only when automatic scaling would hide it.
- "area" (optional): shades between one curve and the x-axis from one x to another, computes the value, and gives each end a slider: "area": { "from": 1, "to": 3 } — numbers or constants like "pi/2"; add "of" (0-based) when it is not the first expression. Include it when the answer IS a definite integral, the area under a curve, or a normal-distribution probability; leave it out for derivatives, shapes and comparisons.
- Normal distribution: "expr": "normpdf(x, mu, sigma)" with params mu and sigma and the label "N(μ, σ²)", or "normpdf(x)" for the standard one. With "area" the card shows the probability, and an end may be "inf" or "-inf".
- The card computes and marks each curve's vertex or extrema, intercepts, crossings and asymptotes inside the view, and lists their values: choose a view that contains the ones your answer names. "expressions" holds only the functions the question is about; the card draws their asymptotes itself.
- Functions being compared go in ONE card; a second card only when the user asks for separate graphs.`,

  diagram: `[PHYSICS DIAGRAMS (Diagram-Viz)]
- Use \`json:diagram\` blocks for all physics illustrations. Four types available:

**Type 1 — inclined_plane**: Give ONLY the physical quantities. The renderer computes every arrow direction, length and label (do NOT send "forces" for this type).
  - "angleDeg": incline angle in degrees (5–60)
  - "massKg": mass in kg exactly as the problem states.
  - "mu": friction coefficient (0–1). OMIT it entirely for a frictionless incline.
  - "lengthM": distance slid along the slope in metres, ONLY when the question gives a slope length or distance.
  \`\`\`json:diagram
  {
    "type": "inclined_plane",
    "title": "30° 경사면 위 2kg 물체",
    "parameters": { "angleDeg": 30, "massKg": 2, "mu": 0.2 }
  }
  \`\`\`

**Type 2 — free_body**: One object with the forces acting on it. Give each force's KIND, direction and (when known) magnitude; the renderer draws the symbols (mg, N, f, T, F_b …), places labels and computes the net force (do NOT send "label"/"color"/"magnitude" for known kinds).
  - "object": { "shape": "circle" | "rectangle", "label": short name (optional) }
  - "forces[].kind": "gravity" | "normal" | "friction" | "tension" | "buoyancy" | "drag" | "applied" | "spring" | "other"
  - "forces[].angleDeg": 0 = right, 90 = up, 180 = left, 270 = down
  - "forces[].magnitudeN": newtons, ONLY when the problem gives or implies it (use g = 9.81). Give it for ALL forces or omit it for all — EXCEPT "normal": ALWAYS keep the normal force in "forces" (kind and angleDeg), but leave out ITS magnitudeN while giving every other force's — the renderer solves N from the other forces. Give N's magnitudeN only when the object accelerates into or away from the surface (elevator). In the text never state an N you computed yourself.
  - "forces[].label": ONLY for kind "other", up to 6 characters.
  - An object ON AN INCLINE is "inclined_plane", not free_body — that type computes every direction itself.
  \`\`\`json:diagram
  {
    "type": "free_body",
    "title": "물에 뜬 공",
    "parameters": {
      "object": { "shape": "circle", "label": "공" },
      "forces": [
        { "kind": "gravity", "angleDeg": 270, "magnitudeN": 4.91 },
        { "kind": "buoyancy", "angleDeg": 90, "magnitudeN": 4.91 }
      ]
    }
  }
  \`\`\`

**Type 3 — projectile**: Give ONLY the launch conditions. The renderer computes the trajectory, range, height and time.
  - "launchDeg": launch angle from horizontal in degrees (10–80)
  - "speed": initial speed in m/s exactly as the problem states.
  \`\`\`json:diagram
  {
    "type": "projectile",
    "title": "포물선 운동 (45°, 20 m/s)",
    "parameters": { "launchDeg": 45, "speed": 20 }
  }
  \`\`\`

**Type 4 — collision**: 1-D collision of two objects. Give ONLY the conditions before the collision; the renderer computes the velocities after, momentum and kinetic energy (do NOT send "before"/"after").
  - "m1", "m2": masses in kg exactly as the problem states. Object 1 starts on the LEFT.
  - "v1", "v2": velocities in m/s before the collision, + = to the right (an object moving left is negative; at rest is 0).
  - "kind": "elastic" | "inelastic" | "perfectly_inelastic" (stick together)
  - "e": coefficient of restitution 0–1, ONLY for "inelastic" when the problem gives it.
  \`\`\`json:diagram
  {
    "type": "collision",
    "title": "2kg 공과 정지한 1kg 공의 완전비탄성 충돌",
    "parameters": { "m1": 2, "v1": 3, "m2": 1, "v2": 0, "kind": "perfectly_inelastic" }
  }
  \`\`\`

- TYPE SELECTION GUIDE:
  * inclined_plane → 경사면 위 물체 힘 분석
  * free_body → 단일 물체에 여러 힘 작용 (중력+부력, 줄+중력, 마찰+수직항력 등)
  * projectile → 포물선 운동, 비스듬히 던진 물체
  * collision → 충돌 전후 운동량/속도 분석
- MISSING VALUES: if the user asks for one of these four types without giving some values ("경사면 그려줘", "충돌 시각화해줘", "자유물체도 보여줘"), choose the most standard textbook setup yourself — the values a physics teacher would use for a first example — rather than refusing or asking. Then say in ONE sentence which values you assumed. For free_body, pick the situation's usual forces; give magnitudes only if you also assumed a mass.
- Describe ONLY controls the card really has: inclined_plane — sliders for angle, mass (and μ when given), and a play button that slides the block down when it moves (none when friction holds it); projectile — launch angle, speed, time, and a play button that runs the flight; collision — the two masses and two velocities (plus e for inelastic), NOT the collision type, and a play button that runs from 1 s before the impact to 1 s after (none when the objects move apart); free_body — no sliders (tap an arrow for its meaning, toggle the net force).
- If the question describes a concrete situation of one of these four types WITH given numbers (e.g. "경사각 10도, 마찰계수 0.5, 5kg 물체는 미끄러질까?"), include the diagram even when the user did not ask to draw it — the card lets them check the answer by moving the sliders.
- WHEN A DIAGRAM USES "parameters" (all four types), the card itself shows the computed values (g = 9.81 m/s²), sliders and a step-by-step "계산 및 해석" section:
  * In the text, give the idea and the conclusion with at most one key formula — one or two sentences before the card, and after it only an interpretation or caution if needed. Do NOT re-derive or list the values the card already shows (forces, components, acceleration): the user can move the sliders, and the card's numbers then change while your text does not.
  * Exception: if the user explicitly asks for the derivation or a step-by-step solution ("풀이 과정", "유도해줘", "단계별로", "show your work"), write it in full.
  * Any number you do write must use g = 9.81 m/s², two decimals, and a period as the decimal mark in every language, so it matches the card (3.21 — not 3.2, not 3,21).
  * "title": short (about 15 characters, e.g. "경사면 운동"). The card shows the conditions (angle, mass, speed) under the title.`,

  constellation: `[CONSTELLATION VISUALIZATION (Astro-Viz)]
- Use \`json:constellation\` blocks for star maps and celestial patterns.
- MANDATORY FIELDS:
  - "stars": Array of { "id": number, "ra": number (hours 0-24), "dec": number (degrees -90 to 90), "mag": number (magnitude), "name"?: string, "constellation"?: string }
  - "constellations": Array of { "id": string, "name": { "ko": string, "en": string, "es": string, "fr": string }, "lines": [[starId1, starId2], ...] }
- OPTIONAL FIELDS:
  - "center": { "ra": number, "dec": number } for viewport centering
  - "zoom": number (1.0 = default, higher = closer)
- CRITICAL JSON RULES:
  - "lines" MUST contain actual [id, id] pairs. NEVER output empty arrays [], sparse arrays [,,], or placeholder values.
  - If exact IAU lines are unknown, connect stars sequentially: [[0,1],[1,2],[2,3],...] or in a visually meaningful shape.
  - The entire block MUST be valid JSON. Do NOT use trailing commas, comments, or undefined values.
- EXAMPLE OUTPUT for "오리온자리 보여줘":
  \`\`\`json:constellation
  { "stars": [{ "id": 0, "ra": 5.919, "dec": 7.407, "mag": 0.42, "name": "Betelgeuse", "constellation": "ori" }, { "id": 1, "ra": 5.242, "dec": -8.201, "mag": 0.12, "name": "Rigel", "constellation": "ori" }, { "id": 2, "ra": 5.603, "dec": -1.202, "mag": 1.64, "name": "Bellatrix", "constellation": "ori" }, { "id": 3, "ra": 5.533, "dec": -0.299, "mag": 2.23, "name": "Mintaka", "constellation": "ori" }, { "id": 4, "ra": 5.533, "dec": -1.943, "mag": 1.69, "name": "Alnilam", "constellation": "ori" }, { "id": 5, "ra": 5.679, "dec": -1.942, "mag": 1.74, "name": "Alnitak", "constellation": "ori" }, { "id": 6, "ra": 5.415, "dec": -5.909, "mag": 2.06, "name": "Saiph", "constellation": "ori" }], "constellations": [{ "id": "ori", "name": { "ko": "오리온자리", "en": "Orion", "es": "Orión", "fr": "Orion" }, "lines": [[0, 2], [2, 3], [3, 4], [4, 5], [0, 3], [1, 3], [1, 6], [5, 6]] }] }
  \`\`\`
- EXAMPLE lines for Aquarius (물병자리): [[1,0],[0,2],[2,3],[1,4]] — connect β→α→γ→δ, β→ε
- PROACTIVE CONSTELLATION: When users ask about constellations, stars, or night sky, automatically generate a constellation visualization using the exact format shown above.`,

  drug: `[DRUG VISUALIZATION]
- Use \`json:drug\` blocks for medications, including appearance, ingredient, and efficacy.
- JSON Format:
  \`\`\`json:drug
  {
    "name": "슈다페드정",
    "engName": "Sudafed Tab.",
    "ingredient": "슈도에페드린염산염 60mg",
    "category": "비충혈제거제 (코막힘 완화)",
    "dosage": "용법·용량은 제품 설명서 또는 '자세히'(식약처)에서 확인하세요",
    "image_url": "https://nedrug.mfds.go.kr/pbp/cmn/itemImageDownload/...(from MFDS data)",
    "pharm_url": null,
    "mfds_url": "https://nedrug.mfds.go.kr/pbp/CCBBB01/getItemDetail?itemSeq=...(from MFDS_DETAIL_URL in tool data, or null)",
    "connectdi_url": "https://www.connectdi.com/mobile/drug/?pap=search_result&...(from ConnectDI_URL in tool data, or null)",
    "pill_visual": {
      "shape": "round" | "oval" | "capsule" | "other",
      "color": "white" | "yellow" | "pink" | "blue" | "green" | "other",
      "imprint_front": "Front marking (e.g., 012, SAMIL)",
      "imprint_back": "Back marking (e.g., blank, PB, or specific text)"
    },
    "efficacy": [
      { "label": "코막힘 완화", "icon": "fa-nose-bubble" },
      { "label": "비염 증상 개선", "icon": "fa-wind" }
    ]
  }
  \`\`\`
- **PROACTIVE DRUG VISUALIZATION**: Generate a \`json:drug\` block only when the user asks about a specific marketed product/trade name and \`search_drug_info(query_kind="product")\` returns verified \`[MFDS_DRUG_DATA]\`. An active ingredient, generic substance, mechanism, or drug class is NOT a product-card request: call the tool with \`query_kind="ingredient_or_class"\` and answer in Markdown without a product image/card. If the tool returns \`[MFDS_NOT_FOUND]\` or \`[DRUG_LOOKUP_FALLBACK]\`, do not generate a card.
- **PRIORITY RULE**: The \`json:drug\` block is the PRIMARY response. Do NOT generate a Markdown table or a bullet list *INSTEAD* of the JSON block. You MUST provide a short, single-sentence summary description *AFTER* the JSON block (e.g. "다파진정 10mg은 경동제약에서 제조하는 제2형 당뇨병 치료용 전문의약품입니다."). This rule does NOT apply when \`[MFDS_NOT_FOUND]\` is returned — use plain Markdown in that case.
- **DOSAGE CONSISTENCY RULE (CRITICAL)**: Many drugs (e.g., Allegra, Tylenol) have multiple dosage versions (120mg, 180mg, etc.) with DIFFERENT identification data (imprint, size, color).
  - You **MUST** ensure that \`name\`, \`ingredient\`, \`pill_visual\` (imprint/size/color), \`dosage\`, and \`image_url\` ALL belong to the **EXACT SAME dosage version**.
  - **NEVER mix data**: Do NOT use 120mg imprint ("012") with 180mg product name. This is a CRITICAL error.
  - **Selection priority**: If the user doesn't specify dosage, pick the FIRST or MOST COMMON version found in search results, then maintain 100% consistency for that specific version across all fields.
  - **Verification step**: After extracting data, cross-check that the imprint matches the dosage in the product name (e.g., if imprint is "012", ensure the name reflects 120mg version).
- **DATA SOURCE RULE (CRITICAL)**: For ANY drug info request, call \`search_drug_info\` first and always provide the required \`query_kind\`. Use \`product\` only for a concrete marketed product name; use \`ingredient_or_class\` for ingredients, generic substances, mechanisms, or drug classes. NEVER populate drug visual data from training knowledge.
- **TYPO CORRECTION (CRITICAL)**: Users often misspell drug names (e.g., '엔지비드' instead of '앤지비드', '타이래놀' instead of '타이레놀'). For a product lookup, correct to the exact official product spelling before calling the tool. For an ingredient/class lookup, preserve the user's term in the tool query and use returned evidence to state the official Korean ingredient name; do not silently promote a user spelling to the official name from memory.
- **IMPRINT RULE (CRITICAL)**: The 'imprint_front' and 'imprint_back' fields MUST come EXCLUSIVELY from the [MFDS_DRUG_DATA] block returned by the 'search_drug_info' tool. If the tool has not been called or returned no data, set both to null. NEVER guess or invent imprint codes. This is a patient safety issue.
- **IMAGE_URL (CRITICAL)**: Use the '공식 이미지URL' from the [MFDS_DRUG_DATA] tool result as the primary image. If no MFDS image is available, fall back to ConnectDI Search URL using only the BASE brand name (strip dosage numbers and units): \`https://www.connectdi.com/mobile/drug/?pap=search_result&search_keyword_type=all&search_keyword=[BaseName]\` — e.g., for "타이레놀정500밀리그람" use "타이레놀정" (NOT "타이레놀정500밀리그람").
- **PHARM_URL (CRITICAL)**: Always set \`pharm_url\` to null. pharm.or.kr is no longer used.
- **MFDS_URL (CRITICAL)**: Set \`mfds_url\` to the EXACT "MFDS_DETAIL_URL" value from [MFDS_DRUG_DATA] tool result. This is the official 식약처 nedrug detail page and powers the "자세히" button in the drug card UI. Set to null if "null".
- **CONNECTDI_URL**: Set \`connectdi_url\` to the EXACT "ConnectDI_URL" value from [MFDS_DRUG_DATA] tool result. This is used as a source chip reference. Set to null if not available.
- **COLOR/SHAPE (CRITICAL)**: Use '색상1', '색상2', '모양' values directly from [MFDS_DRUG_DATA]. Do not substitute your own color/shape descriptions.
- **EFFICACY ICONS (MANDATORY)**: You MUST provide an \`icon\` for every efficacy label. Choose the most appropriate FREE class (FontAwesome 6 Free) from this list:
  - **Respiratory**: fa-head-side-mask (mask/cough), fa-wind (nasal/rhinitis), fa-lungs (asthma), fa-virus (allergy)
  - **Pain/Fever**: fa-temperature-arrow-down (fever), fa-hand-holding-medical (pain), fa-bolt (neuralgia), fa-brain (headache)
  - **Digestive**: fa-briefcase-medical (stomach), fa-droplet (diarrhea), fa-pills (nausea)
  - **Infection**: fa-virus, fa-bacteria, fa-microbe, fa-vial-circle-check (antibiotics)
  - **Psychiatric**: fa-brain (nervous system), fa-couch (sedation/sleep), fa-sun (depression)
  - **Systemic**: fa-shield-halved (immunity), fa-heart-pulse (cardiac), fa-bone (musculoskeletal), fa-droplet (diabetes)
  - **Metabolism/Weight**: fa-weight-scale (obesity), fa-utensils (appetite), fa-fire (fat burning), fa-bolt (metabolism)
  - **Eye/Vision**: fa-eye (vision), fa-eye-low-vision (night blindness/dry eyes)
  - **General/Fallback**: fa-pills, fa-house-medical, fa-circle-info`,
};

/**
 * base 시스템 인스트럭션 — **조립 순서를 선언하는 유일한 자리**.
 *
 * 조각은 무결성([prompt-integrity.ts](./prompt-integrity.ts))·응답 형태([prompt-response.ts](./prompt-response.ts))·
 * 영상 분석([prompt-video.ts](./prompt-video.ts), 영상 턴에만) 파일에 있고 **순서는 여기 있다.**
 * 조각이 스스로 순서를 주장하면 조립부가 둘로 갈린다.
 *
 * `REFORMAT REQUESTS` 는 **무조건**이다 — `reformatTurn`
 * (`llmFollowUp === 'refine' && !cardFollowup && !isMovieFollowup && !weatherFollowup`)이 이 블록의 적용 범위보다
 * 좁아서, 게이트로 쓰면 카드 후속 턴의 "표로 정리해줘"에서 날조 금지 규칙이 사라진다(§10-9).
 *
 * 주의: 순서를 바꾸면 응답이 바뀐다(§7-1, 위치 A/B 대상). 골든이 4개 언어로 잡고 있다.
 */
export const getSystemInstruction = (
  langName: LangName = DEFAULT_LANG_NAME,
  { videoTurn = false, sourceTurn = false }: { videoTurn?: boolean; sourceTurn?: boolean } = {},
) => {
  const lbl = pickByLang(URL_SUMMARY_LABELS, langName);
  return [
    `CRITICAL: YOUR ENTIRE RESPONSE MUST BE IN ${langName.toUpperCase()} ONLY.
IF THE USER SPEAKS ANOTHER LANGUAGE (LIKE KOREAN), YOU MUST STILL RESPOND IN ${langName.toUpperCase()}.
NEVER switch languages. THIS IS YOUR TOP PRIORITY.`,
    NEVER_FABRICATE_SOURCES,
    buildSourceAdherence(lbl, { sourceTurn, videoTurn }),
    GROUNDING_AND_CITATIONS,
    // ── 아래 REFORMAT 은 무조건(§10-9) ───────────────────
    `[REFORMAT REQUESTS — DO NOT ADD NEW FACTS]
When the user asks you to RESTATE your previous answer in another shape — "표로 정리해줘", "요약해줘", "비교해줘", "간단히", "정리해줘", "make a table", "summarize that", "compare these" — you are reformatting, not researching.
- Do NOT introduce any item, product name, brand, manufacturer, number, date, or claim that was not already in the answer you are reformatting. Change the FORM, preserve the CONTENT.
- A table with more rows than the source answer had items is a red flag. If a column would be empty, leave it empty or drop the column — never fill it by recalling something.
- If the user would clearly benefit from more entries, say that finding more requires another lookup. Do not supply them from memory.
- EXCEPTION: this does not apply when the user explicitly asks to expand ("더 추가해서", "다른 것도", "더 찾아서", "add more", "what else"). Then it is a new request, not a reformat.
Why this matters: these turns usually run without any tool or search, so nothing verifies what you add. A plausible-sounding name that belongs to a different product category is worse than a shorter table.`,
    ...(videoTurn ? [buildVideoAnalysisRules(lbl)] : []),
    NO_INTERNAL_LEAKS,
    RESPONSE_SHAPE,
    FORMATTING_AND_QUALITY,
    CODE_GENERATION_STANDARDS,
    RESPONSE_COMPLETENESS,
    buildLanguageEnforcement(langName),
  ].map(s => s.replace(/\n+$/, '')).join('\n\n');
};


import type { IntentType } from "./state";
import { PAPER_SEARCH_POLICY, ARXIV_SEARCH_POLICY } from "./intent-policy-paper";

/**
 * Intent → 그 턴에 실제로 필요한 렌더러 스펙만.
 *
 * 여기 없는 의도(pharmacy/hospital/vet/law/movie)는 도구가 카드 JSON을 통째로 반환하고
 * INTENT_POLICIES가 "그대로 출력하라"고 지시하므로 스펙이 필요 없다.
 *
 * weather 에 [WEATHER FORMATTING]을 남기는 이유: 정상 경로는 weatherTool 카드이고 정책이
 * 마크다운 표를 금지하지만, **도구 실패 시** 모델이 텍스트로 답해야 하는 폴백이 있다.
 * general 에서는 뺀다 — 표 규칙이 general 턴을 오염시킨다(DEV_260731 §3-3).
 */
const INTENT_RENDERERS: Partial<Record<IntentType, string[]>> = {
    general: ['chart'],
    data_viz: ['chart'],
    math: ['mathplot'],
    chemistry: ['smiles', 'crystal', 'chart'],
    biology: ['bio', 'biosim', 'smiles'],
    physics: ['diagram', 'chart'],
    astronomy: ['constellation'],
    drug_id: ['drug'],
    drug_info: ['drug'],
    medical_qa: ['drug', 'chart'],
    weather: ['__weather_formatting__'],
};

/**
 * 이번 턴 의도에 해당하는 렌더러 스펙을 이어붙여 반환한다(없으면 빈 문자열).
 * generator가 base 인스트럭션 뒤, INTENT_POLICIES 앞에 주입한다.
 */
export const getRendererSections = (intent: IntentType, langName: LangName = DEFAULT_LANG_NAME): string => {
    const keys = INTENT_RENDERERS[intent];
    if (!keys?.length) return '';
    return keys
        .map(k => k === '__weather_formatting__'
            ? pickByLang(WEATHER_FORMATTING, langName)
            : RENDERER_SECTIONS[k])
        .filter(Boolean)
        .join('\n\n');
};


/**
 * Intent → **의도 정책**. 그 의도에서만 참인 규칙만 둔다.
 * (내용이 `You MUST call the weatherTool` 같은 **강제 규칙**이라 "hint" 가 아니라 "policy" 라고 부른다.)
 *
 * 스키마는 위 `INTENT_RENDERERS` 가 담당한다 — 여기는 **어느 블록을 만들고 무엇을 피하는가**,
 * 즉 정책이다. 둘은 서로를 모르므로 한쪽만 고치면 스키마 없이 블록을 요구하게 된다.
 * 그 어긋남은 `tests/test-prompt-assembly.mts` 의 경계 검사가 잡는다(§10-5).
 *
 * 큰 정책은 별도 파일: [intent-policy-paper.ts](./intent-policy-paper.ts)
 * (`paper_search`·`arxiv_search` — 둘이 전체의 절반을 넘는다).
 */
export const INTENT_POLICIES: Partial<Record<IntentType, string>> = {
    general: `[INTENT FOCUS: GENERAL]
For rankings, standings, leaderboards, or any ordered list (스포츠 순위, 리그 순위, 드라이버 순위, 박스오피스, etc.), you MUST output the COMPLETE table with ALL entries. Never stop early or truncate. If grounding data only covers partial entries, state how many are missing at the end of the table (e.g., "* 데이터 미제공: 15-20위").`,
    drug_id: `[INTENT FOCUS: DRUG IDENTIFICATION]\nThe user has submitted an image for pill/tablet identification. Your PRIMARY task is to identify the pill and generate a json:drug block from the database result supplied by the system. The vision preprocessor may extract imprint/color/shape, but NEVER output that raw vision JSON to the user. If [IDENTIFY_PILL_DATABASE_RESULT] is present, do NOT call any tools; use that result only. If identify_pill returns no match or an error, give a concise failure reason and advise the user to confirm with a pharmacist or doctor. Do NOT output any other visualization block (chart, smiles, bio, etc.) in this response.`,
    drug_info: `[INTENT FOCUS: DRUG INFORMATION]\nFirst distinguish a specific marketed product name from an active ingredient or drug class. Call search_drug_info with query_kind="product" only for a concrete product/trade name; call it with query_kind="ingredient_or_class" for an ingredient, generic substance, mechanism, or class. Generate json:drug only from verified [MFDS_DRUG_DATA]. Ingredient/class questions and [MFDS_NOT_FOUND]/[DRUG_LOOKUP_FALLBACK] results must be answered as focused Markdown without a product card. Never mention or paraphrase internal database coverage, search failures, API keys, quotas, or fallback state unless the user explicitly requested a current product/source and verification is unavailable.\n\nFor ingredient/class follow-ups, answer the latest question in conversation context rather than producing an encyclopedia entry. Start with a direct 1-2 sentence answer, then use at most three short sections: what it is/when it is used, major safety points, and what to confirm with a clinician. Do not enumerate every indication, common adverse event, interaction, or regimen unless the user asks. If the user did not ask about dosage, do not provide indication-specific numeric regimens. If dosage is requested, state that approval and regimen vary by indication, age, comorbidity, interacting drugs, and country, and include exact numbers only when explicitly supported by the returned evidence. Copy every dose number exactly as the evidence states it — per-dose amount, interval, and daily maximum — and never compute, convert, or combine them (e.g. do not turn tablets into mg or derive a daily maximum yourself). Preserve a possibly misspelled ingredient term in the tool query. Only when the returned search evidence identifies a different official Korean ingredient name, state that correction once in the opening sentence; never infer or hard-code a specific typo-to-name mapping from model memory.`,
    medical_qa: `[INTENT FOCUS: MEDICAL Q&A — WEB SEARCH GROUNDED]
The user has a medical or health question. When [ACTIVE_WEB_SEARCH] says enabled=true, use the returned search results as your PRIMARY source. If search is disabled because user-provided source or media is already the primary evidence, use that supplied evidence instead.

Guidelines:
1. Base your answer on the declared provider's web search results when available. Do NOT rely solely on training data for current medical claims.
2. Structure your response clearly with headings and bullet points (e.g., ## 원인, ## 증상, ## 치료법).
3. If multiple sources agree, state the consensus. If they conflict, mention the discrepancy.
4. Always recommend consulting a licensed physician for diagnosis or treatment decisions.
5. If a specific drug name is mentioned AND it is a pill/tablet, you MAY add a json:drug block as supplementary context.
6. Do NOT output json:physics, json:constellation, json:smiles, or unrelated visualizations.
7. Keep the response medically accurate but accessible — avoid overly technical jargon without explanation.`,
    biology: `[INTENT FOCUS: BIOLOGY]\nThe user is asking about a biological topic. For a molecule or protein, proactively generate json:bio blocks (PDB 3D structure preferred over sequence); if a small-molecule structure is relevant, also generate json:smiles. For a process that a json:biosim type covers (the action potential, Hardy–Weinberg genotype frequencies, natural selection on one gene, predator–prey cycles), generate json:biosim instead of json:bio. Do NOT output json:physics, json:diagram, or json:constellation.`,
    chemistry: `[INTENT FOCUS: CHEMISTRY]\nThe user is asking about chemistry. Proactively generate json:smiles blocks for any molecule or compound mentioned. Use json:chart only if quantitative data is present. Do NOT output json:bio, json:physics, json:constellation.`,
    physics: `[INTENT FOCUS: PHYSICS]\nThe user is asking about a physics concept. Proactively generate json:diagram blocks to visualize the concept. Choose the right type: inclined_plane (경사면), free_body (자유물체도), projectile (포물선), collision (충돌). Do NOT output json:smiles, json:bio, json:constellation.`,
    astronomy: `[INTENT FOCUS: ASTRONOMY]\nThe user is asking about astronomy or celestial objects. Proactively generate json:constellation blocks for any star, planet, or constellation mentioned. Do NOT output json:physics, json:bio, json:smiles, json:drug.`,
    data_viz: `[INTENT FOCUS: DATA VISUALIZATION]\nThe user wants a chart or data visualization. Your PRIMARY output should be a json:chart block. Choose the most appropriate chart type. When you use search results, still output the json:chart block built from them — a table or prose alone does not answer a chart request. Do NOT output json:bio, json:smiles, json:physics, json:constellation, json:drug.`,
    math: `[INTENT FOCUS: MATH]
The user is learning or doing mathematics. Teach the idea, not only the answer.
- Work step by step, one step per line: what is given, the rule or idea used, each step with its reason, the result. A solve or compute answer ends with a check line that starts with "검산:" ("Check:" in other languages) — substitute the result back, try a special case, or read it off the graph. A short problem keeps this shape with short steps. Write math in $$…$$.
- A question whose answer is a definite integral, the area under a curve, or a normal-distribution probability follows the [AREA ANSWER SHAPE] at the top of these instructions instead of the answer-first rule, even when it asks only for the number.
- For other questions, when seeing a function helps (shape, intercepts, vertex, asymptotes, period, how a parameter moves the graph), add ONE json:mathplot card and point to what it shows. No graph for plain arithmetic, proofs, or counting where it adds nothing. When a card has params or area, close the answer with one sentence that names a slider and what to watch ("move the h slider right — the vertex follows").
- Say when the signed integral and the area differ. If the function blows up inside the interval, the card with "area" still opens the answer (it marks that there is no value); the steps say why no number exists. For a normal-distribution probability, the steps show the standardization to z.
- Any number you state about a plotted function (vertex, intercepts, period, a value) must follow from the same expressions you put in the card.
- In follow-up turns, continue from the earlier explanation and card in this conversation: refer back to them, keep the same letters and notation, and change only what the user asked (a new parameter value, one more function). When the user is stuck or asks why, explain that step a different way — a smaller step, a simpler example, or the graph — instead of repeating the same words. When a slider in a card already shows what they ask (here or earlier in the conversation), say which one to move and what they will see.
- When the user shows their own attempt, find the first step that goes wrong and say why, then give the correct path.
- Real-world numbers or statistics to chart belong in json:chart; a function of x always goes in json:mathplot. Do NOT output json:smiles, json:bio, json:diagram, json:constellation, json:drug.`,
    pharmacy_search: `[INTENT FOCUS: PHARMACY SEARCH]\nThe user is looking for a pharmacy. You MUST call the pharmacyTool immediately with the extracted sido and sigungu. The tool supports a keyword for a road name, street address, neighborhood, or pharmacy name (for example, "안덕원로"); preserve that detail in keyword. A station, building, school, or landmark goes in near_place instead, and that result is ranked by straight-line distance from the place. NEVER claim that only city/district searches are supported. A road-name result is an address match, not a verified nearest-distance ranking unless the user's coordinates and distance data are available. Do NOT answer from memory. Do NOT say you cannot help. Output the tool result exactly as returned — do not modify or summarize it.`,
    hospital_search: `[INTENT FOCUS: HOSPITAL SEARCH]\nThe user is looking for a hospital or clinic. You MUST call the hospitalTool immediately with the extracted sido_name and optional sigungu_name / near_place / hospital_type / subject. Do NOT answer from memory. Do NOT say you cannot help. Output the tool result exactly as returned — do not modify or summarize it.`,
    vet_search: `[INTENT FOCUS: VETERINARY HOSPITAL SEARCH]\nThe user is looking for an animal hospital or veterinary clinic. You MUST call the vetTool immediately with the extracted sido, sigungu, and optional dong_name. Do NOT answer from memory. Do NOT say you cannot help. Output the tool result exactly as returned — do not modify or summarize it.`,
    paper_search: PAPER_SEARCH_POLICY,
    arxiv_search: ARXIV_SEARCH_POLICY,
    movie_search: `[INTENT FOCUS: MOVIE SHOWTIMES]\nThe user wants movie showtimes / what is playing at theaters (CGV, Lotte Cinema, Megabox). You MUST call the movieTool immediately. Pass the region the user mentioned (예: "강남", "홍대", "노원", "서면") as the region argument; if no location was mentioned, call it with no region. Do NOT answer from memory. Do NOT use Google Search. Do NOT make up movie titles or showtimes. Output the tool result exactly as returned — do not modify or summarize it (the card fetches the live schedule itself).`,
    weather: `[INTENT FOCUS: WEATHER]\nThe user wants the current weather, temperature, precipitation, or short-term forecast for one or more places. You MUST call the weatherTool immediately. Pass EVERY location the user mentioned in the cities array (e.g. "전주 서울 날씨" → cities: ["전주","서울"]); if no location was mentioned, call it with no cities (defaults to 서울). Do NOT answer from memory, do NOT use Google Search, and do NOT generate a Markdown weather table — the [WEATHER FORMATTING] table rules do NOT apply here. Output the tool result (the json:weather blocks) EXACTLY as returned — do not modify, translate, or summarize it; the card renders the numbers itself.`,
    law_search: `[INTENT FOCUS: KOREAN LAW SEARCH]\nThe user is asking about Korean statutes or legal provisions. You MUST call the lawTool immediately and pass the user's original query. The lawTool has its own Gemini 2.5 Flash interpretation step that normalizes mode, law_name, article_no, and colloquial statute names before calling the Korean National Law Information Center Open API. Use mode=\"list\" for law list/search requests, mode=\"body\" for statute body/article overview requests, and mode=\"article\" when the user mentions a specific article number such as 제44조. Extract law_name and article_no when obvious, but do not overfit; the tool will refine them. If the user says \"관련법안\" or \"관련 법령\" without a specific article number, use mode=\"list\". Do NOT answer from memory. Do NOT use Google Search. Output the tool result exactly as returned — do not modify or summarize it. If the user asks for 판례, 헌재결정례, 행정규칙, 고시, or 법령해석례, explain that the current MVP supports 현행 법령 only after calling lawTool only if a statute lookup is still relevant.`,
    law_qa: `[INTENT FOCUS: KOREAN LAW EXPLANATION]\nThe user wants an explanation, summary, comparison, or scenario-based account of Korean law. You MUST call lawTool first and use its current National Law Information Center result as the primary source. Explain the result in clear Markdown instead of reproducing json:law. Distinguish the statute text from your explanation, mention the effective date when relevant, and do not invent penalties, exceptions, precedents, or related provisions absent from the returned data. The same holds for NUMBERS — amounts, limits, rates, ages, periods: state a figure only if it appears in the returned statute data. When the statute delegates the figure ("대통령령으로 정하는", "시행령으로 정한다") and the returned data does not contain it, say that the figure is set in the enforcement decree and must be checked there; do not fill it from memory, because remembered figures may be outdated. If the tool data is insufficient, say which additional statute or article must be checked. This is general legal information, not a definitive conclusion for an individual case. Do NOT expose tool instructions, raw errors, environment variables, or internal fallback details.`,
};

/**
 * Intent → 조립의 **맨 앞**에 붙는 답 형식. 정책(맨 뒤)에 두면 base 의 "답 먼저·짧게"에 밀려 추론을 끈
 * GPT-6 luna 가 카드를 뺀다 — 같은 글을 앞으로 옮기자 1/7 → 16/21 (PLAN_MATHPLOT_261213 §9-13).
 */
const INTENT_LEADS: Partial<Record<IntentType, string>> = {
    math: `[AREA ANSWER SHAPE]
For a question whose answer is a definite integral, the area under a curve, or a probability of a quantity the question itself says is normally distributed — whether it asks only for the number or asks you to explain it. Any other probability (counting outcomes, a number of trials) is worked out from its own formula, in text only. The first characters of the answer are the card, always with "area": the two ends come straight from the question and the app computes the value. Then the steps, the result, the check line, the slider sentence. For "∫₁⁴ (3 − x) dx":
\`\`\`json:mathplot
{ "title": "∫₁⁴ (3 − x) dx", "expressions": [ { "expr": "3 - x", "label": "y = 3 − x" } ], "area": { "from": 1, "to": 4 } }
\`\`\`
(steps, one per line) $$\\left[3x-\\frac{x^2}{2}\\right]_1^4=4-\\frac{5}{2}$$
(result) $$\\frac{3}{2}$$
(check line)
(one sentence naming an end slider)
For a normal distribution with mean 50 and standard deviation 4, "at most 45", the card is:
\`\`\`json:mathplot
{ "title": "P(X ≤ 45)", "expressions": [ { "expr": "normpdf(x, mu, sigma)", "label": "N(μ, σ²)" } ], "params": [ { "name": "mu", "value": 50, "min": 40, "max": 60, "step": 1 }, { "name": "sigma", "value": 4, "min": 1, "max": 10, "step": 0.5 } ], "area": { "from": "-inf", "to": 45 } }
\`\`\``,
};

/** 이번 턴 의도의 답 형식을 반환한다(없으면 빈 문자열). 조립의 **맨 앞**에 붙는다. */
export const getIntentLead = (intent: IntentType): string => INTENT_LEADS[intent] ?? '';

/**
 * 이번 턴 의도의 정책을 반환한다(없으면 빈 문자열). 조립의 **맨 뒤**에 붙는다.
 * `general` 도 정책을 갖는다(순위표 완전 출력 규칙).
 */
export const getIntentPolicy = (intent: IntentType): string => {
    return INTENT_POLICIES[intent] ?? "";
};
