import { previewWithoutSourceLinks } from '../../lib/stream-preview';
import { cardHasResults, pendingCardBlocks, dropMarkersOutsideRange, linkWebMarkers, repairPaperMarkerLinks, PINNED_CARD_INTENT_SET } from './card-tool-output';
import { interleaveWeatherSummaries } from './weather-summary';
import { isInternalLlmEvent } from './internal-llm';
import { stripFabricatedCitations } from './gemini-citations';
import type { WeatherLang } from '../../lib/weather-labels';
import { checkTodayClaim } from './today-guard';
import { drugCardSources } from './drug-card-urls';
import { STATUS_EVENT, statusForRouter } from './status-event';
import { dropBrokenSmilesBlocks } from './smiles-guard';

/**
 * `graph.streamEvents` 이벤트 → SSE 프레임 — 순수 디스패처.
 *
 * route.ts 의 스트림 안 인라인이 아니라 여기 두는 이유: 하니스가 가짜 이벤트를 넣고 나온 프레임을
 * 검사할 수 있어야 한다(모델·네트워크 없이). 분기 순서가 결함을 만든다 — 이름 필터 없는 `on_tool_end`
 * 분기 하나가 뒤의 카드 분기와 검색 분기를 통째로 삼킬 수 있다 → DEV_260830 §6.14
 *
 * 상태는 route.ts 가 아니라 여기가 갖는다. `fullAiResponse` 는 저장·빈응답 판정에,
 * `allSources` 는 grounding_sources 저장에 쓰이므로 `state` 로 그대로 노출한다.
 */
export interface DispatchState {
    /** 사용자에게 나간 본문 전체 — 비어 있으면 `empty_model_response` 다. */
    fullAiResponse: string;
    /**
     * GPT 스트리밍 조각으로 화면에 미리 나간 글(정리 전 원문). 최종 본문은 generator 끝에 정해진다 —
     * 다르면 `replaceText` 로 바꿔 끼우고 비운다. 중지(■)·끊김 때는 이것이라도 저장한다.
     */
    previewText: string;
    /** 조각 원문 누적 — 화면엔 출처 링크를 뺀 앞부분만 나간다(lib/stream-preview.ts) */
    previewRaw: string;
    allSources: any[];
    /** router 가 정한 intent. 카드 전송 판정과 sports 게이트가 함께 본다. */
    detectedIntent: string;
    /** 날씨와 함께 물은 카드 밖 정보(미세먼지 등) — route 의 카드 뒤 단계가 그 부분만 검색한다(PLAN_WEATHER_COMPOSITE_261125). */
    weatherExtra?: string;
    /** 청크 경계에 걸린 미완성 인용 마커 보류분. */
    lcCitationBuffer: string;
    /**
     * 이번 턴 논문 카드의 건수 — 인용 마커 `[n]` 이 가리킬 수 있는 최대값이다.
     *
     * 멀티턴에서 모델이 지난 턴 카드의 번호를 가져다 쓴다(이번 카드가 1건이면 `[5]` 는 가리킬 곳이 없다).
     * `pinCardToProse` 의 같은 방어는 최종 메시지에만 걸려, 산문을 토큰으로 흘리는 Gemini 경로에서는 늦다.
     * 도구 종료 이벤트가 본문 첫 토큰보다 먼저 오므로 여기서 건수를 잡아 스트림에도 같은 계약을 적용한다 → DEV_260831
     * 0 은 "모른다" 와 "0건" 을 함께 뜻하고, 둘 다 아무것도 하지 않는다. 0건 턴의 마커 날조는 라이브 하니스가
     * 따로 본다(`live-paper-card.mts` 0건 경로).
     */
    pinnedPaperCount: number;
    /** 카드 논문의 인용 URL — `[N](url)` 의 번호를 URL 로 교정하는 근거(순서 = 카드 순번). */
    pinnedPaperUrls: string[];
    /** 최신 동향 턴의 웹 출처 — 번호는 카드 논문 뒤에 이어진다(trend-research.ts) */
    webRefs: { title: string; uri: string; citationNumber: number }[];
    /** 마지막으로 보낸 진행 상태 — 같은 상태를 두 번 보내지 않는다(재시도 루프가 검색을 다시 켜도). */
    lastStatus: string;
    /** [turn] 로그 재료 — 클라이언트로 보내지 않는다(turn-log.ts 가 열거값으로 다시 거른다) */
    turn: { intentFrom?: string; provider?: string; model?: string; search?: boolean; searchBy?: string; retries?: string[]; downgradeBy?: string; smilesDropped?: number; /** 답이 중간에 끊긴 까닭(cut-off.ts) — route 가 화면·저장에 쓴다 */ cutOff?: string;
        /** 라우터 노드 소요(ms)·검색 필요 판정 — 제한 시간·검색 미실행을 [turn] 으로 보기 위해(PLAN_STABILITY_261112 §3) */
        routerStartedAt?: number; routerMs?: number; routerRetries?: number; needsSearch?: boolean };
}

export interface StreamDispatch {
    handle: (event: any) => void;
    /**
     * 그래프가 노드 안에서 직접 부르는 전송 콜백(`compileAgentGraph` 의 sendEvent).
     *
     * **디스패치가 만들어야 한다.** route.ts 가 따로 만들면 `fullAiResponse` 가 둘로 갈려, 디스패치는
     * "아직 아무것도 안 나갔다" 고 보고 `on_chain_end generator` 에서 최종 메시지를 다시 보낸다(답이 두 번 찍힘) → DEV_260831
     */
    trackingEvent: (data: any) => void;
    state: DispatchState;
}

/**
 * `timeZone` 은 **사용자 tz** 다. 서버 로컬(Vercel = UTC) 로 오늘을 계산하면 KST 09:00
 *   이전에 하루가 어긋나 — 자정 직후 결함을 잡으려는 가드가 자정 직후에 스스로 틀린다.
 *   기본값은 generator·route 와 같은 `Asia/Seoul` 로 맞춘다.
 */
export function createStreamDispatch(
    sendEvent: (data: any) => void,
    options: { timeZone?: string; lang?: WeatherLang } = {},
): StreamDispatch {
    const timeZone = options.timeZone || 'Asia/Seoul';
    const lang: WeatherLang = options.lang ?? 'ko';
    const st: DispatchState = {
        fullAiResponse: '',
        previewText: '',
        previewRaw: '',
        allSources: [],
        detectedIntent: '',
        lcCitationBuffer: '',
        pinnedPaperCount: 0,
        pinnedPaperUrls: [],
        webRefs: [],
        lastStatus: '',
        turn: {},
    };
    /** 진행 상태(server/agent/status-event.ts) — 본문이 이미 나가기 시작했으면 의미가 없으니 보내지 않는다. */
    const sendStatus = (kind: string | null) => {
        if (!kind || kind === st.lastStatus || st.fullAiResponse || st.previewText) return;
        st.lastStatus = kind;
        sendEvent({ status: kind });
    };

    // 닫힌 `[1]` 도 보류 대상이다 — 다음 청크가 `(` 로 시작하면 그건 실제 링크 `[1](url)` 이라
    // 지우면 안 되는데, 청크 경계에서는 아직 알 수 없다(`]?` 로 열린 `[1` 과 닫힌 `[1]` 을 함께 잡는다).
    // 링크형 `[1](https://…` 이 청크 경계에서 쪼개지는 경우도 닫는 `)` 가 올 때까지 붙잡는다 —
    // URL 이 절반만 온 상태에서는 `repairPaperMarkerLinks` 가 대상을 판정할 수 없다.
    // 묶음 안은 납작한 글자 모음 + 상한 — `\s*` 가 겹치면 `[1 - - - …` 에서 시간이 지수로 는다
    const incompletecitation = /\s?\[[\d\s,~–—-]{0,80}\](?:\([^)\s]*)?$|\s?\[[\d\s,~–—-]{0,80}$/;
    // 가짜 번호 제거 — `(?!\()` 로 실제 링크 `[1](url)` 는 보존한다(gemini-citations.ts 와 동일 규칙).
    //
    // 논문 의도에서는 **끈다.** 이 턴의 `[1]`·`[2]` 는 **도구가 돌려준 논문 목록의 순번**이고 프롬프트가
    // 붙이라고 지시한다 — 지우면 산문과 카드를 잇는 끈이 사라진다. 이 턴은 Google grounding 이 붙지 않고
    // (allTools=[paperTool]) 도구 결과만 근거라, 이 방어가 막으려는 "grounding URL 을 가리키는 가짜 번호"가
    // 생길 경로가 없다.
    const stripFabricated = (t: string) => stripFabricatedCitations(t, st.fullAiResponse);
    // 실제 스트리밍이 쓰는 건 이쪽이다 — 논문 턴에서만 위 규칙을 건너뛴다.
    // 논문 턴에서는 마커를 지우는 대신 **카드 범위 밖만** 걷어낸다(건수를 모르면 그대로 통과).
    // 논문 턴: 먼저 링크형 번호를 URL 로 교정하고(카드 밖 논문 인용은 마커를 뗀다),
    // 그 다음 남은 맨 마커의 범위를 본다. 순서가 반대면 교정 전 번호로 범위를 재게 된다.
    const stripCitations = (t: string) => PINNED_CARD_INTENT_SET.has(st.detectedIntent)
        ? dropMarkersOutsideRange(linkWebMarkers(repairPaperMarkerLinks(t, st.pinnedPaperUrls), st.pinnedPaperCount, st.webRefs), st.pinnedPaperCount)
        : stripFabricated(t);

    const handle = (event: any) => {
      const data = event.data;
      const langGraphNode = (event as any).metadata?.langgraph_node;

      if (event.event === 'on_chat_model_stream') {
        // 최종 생성 노드의 본문 토큰만 스트리밍한다. 다른 노드의 중첩 LLM 호출
        // (vision OCR, `tools` 노드 안 searchDrugInfoTool 의 Gemini Vision 각인 판독)은
        // 그렇지 않으면 출력(예: "JP","W")이 실제 json:drug 블록보다 먼저
        // 사용자 답변에 새어 나간다.
        if (langGraphNode !== 'generator') return;
        // GPT 경로는 도구가 generator 안에서 돈다 → 노드 이름만으로는 내부 호출을 못 거른다(internal-llm.ts).
        if (isInternalLlmEvent(event)) return;
        const chunk = data?.chunk;
        const chunkText = chunk?.content;
        if (chunkText && typeof chunkText === 'string') {
          const combined = st.lcCitationBuffer + chunkText;
          st.lcCitationBuffer = '';
          let sanitizedText = combined.replace(/(.)\1{49,}/g, '$1$1$1');
          sanitizedText = sanitizedText.replace(/(?:```json\s*)?\{\s*"tool_code":\s*".*?"\s*\}(?:\s*```)?/gs, '');
          // 보류가 **먼저**다. 끝에 걸린 `[1]` 을 먼저 지워 버리면 다음 청크의 `(url)` 만
          //    남아 화면에 생 URL 이 뜬다(실제 링크가 청크 경계에서 쪼개지는 경우).
          const incomplete = sanitizedText.match(incompletecitation);
          if (incomplete) { st.lcCitationBuffer = incomplete[0]; sanitizedText = sanitizedText.slice(0, -st.lcCitationBuffer.length); }
          sanitizedText = stripCitations(sanitizedText);
          sanitizedText = sanitizedText.replace(/`?json:drug`?\s*블록은\s*생성(?:하지\s*마세요|할\s*수\s*없습니다)[.]?\s*/g, '');
          sanitizedText = sanitizedText.replace(/\[MFDS_NOT_FOUND\][^\n]*/g, '');
          sanitizedText = sanitizedText.replace(/⚠️\s*CRITICAL INSTRUCTION:[^\n]*/g, '');
          if (sanitizedText.trim()) { st.fullAiResponse += sanitizedText; sendEvent({ text: sanitizedText }); }
        }
        const gm = chunk?.response_metadata?.groundingMetadata || chunk?.additional_kwargs?.groundingMetadata;
        if (gm?.groundingChunks) {
          const sources = gm.groundingChunks.map((c: any) => c.web ? { title: c.web.title, uri: c.web.uri } : null).filter(Boolean);
          if (sources.length > 0) { sources.forEach((s: any) => { if (!st.allSources.some((e: any) => e.uri === s.uri)) st.allSources.push(s); }); sendEvent({ sources: st.allSources }); }
        }
      } else if (event.event === 'on_tool_end' && ['search_papers', 'search_arxiv'].includes(event.name)) {
        /**
         * 논문 도구가 돌려준 카드의 건수를 잡는다 — 본문 스트림보다 먼저 오는 이벤트다.
         *
         * **이름으로 좁혀야 한다.** `on_tool_end` 전체를 잡으면 else-if 체인이라 아래의 카드 분기
         * (pharmacy·hospital·vet·law·movie·weather)와 검색 분기가 통째로 죽는다 → DEV_260830 §6.14
         */
        const out = String(data?.output?.content ?? data?.output ?? '');
        const block = out.match(/```json:paper\s*\n([\s\S]*?)\n```/);
        if (block) {
          try {
            const papers = JSON.parse(block[1])?.papers;
            if (Array.isArray(papers)) {
              st.pinnedPaperCount = papers.length;
              st.pinnedPaperUrls = papers.map((pp: any) => String(pp?.url ?? ''));
              // 카드는 답 끝에 붙는다 — 본문의 `[n]` 이 처음부터 칩으로 보이게 목록만 먼저
              if (papers.length) sendEvent({ paperRefs: papers.map((pp: any) => ({ title: String(pp?.title ?? ''), url: String(pp?.url ?? '') })) });
            }
          } catch { /* 부분 출력·에러 카드 — 0 으로 두면 아무것도 하지 않는다 */ }
        }
      } else if (event.event === 'on_custom_event' && event.name === STATUS_EVENT) {
        sendStatus(data?.kind ?? null);
      } else if (event.event === 'on_chain_start' && event.name === 'router') {
        st.turn.routerStartedAt = Date.now();
      } else if (event.event === 'on_chain_end' && event.name === 'router') {
        if (st.turn.routerStartedAt !== undefined) st.turn.routerMs = Date.now() - st.turn.routerStartedAt;
        // vision 으로 가는 턴은 판정이 없다 → 비워 둔다
        if (typeof data?.output?.needsSearch === 'boolean') st.turn.needsSearch = data.output.needsSearch;
        // 라우터 LLM 실패 사유 — 횟수는 따로, 사유는 생성 재시도와 같은 목록에(발생 순)
        if (Array.isArray(data?.output?.routerRetries)) {
          const rr = data.output.routerRetries.filter((r: unknown) => typeof r === 'string');
          st.turn.routerRetries = rr.length;
          if (rr.length) (st.turn.retries ??= []).push(...rr);
        }
        // router가 정한 intent를 캡처 — generator 스트리밍보다 먼저 끝나므로 sports 게이트에 사용.
        const ri = data?.output?.intent;
        if (typeof ri === 'string') st.detectedIntent = ri;
        if (typeof data?.output?.weatherExtra === 'string' && data.output.weatherExtra) st.weatherExtra = data.output.weatherExtra;
        if (typeof data?.output?.intentFrom === 'string') st.turn.intentFrom = data.output.intentFrom;
        sendStatus(statusForRouter(data?.output));
      } else if (event.event === 'on_chain_end' && event.name === 'LangGraph' && st.lcCitationBuffer) {
        // 스트림 끝이라 뒤에 `(` 가 올 일이 없다 → 보류분에도 가짜 번호 제거를 적용해 flush.
        const flushed = stripCitations(st.lcCitationBuffer); st.lcCitationBuffer = '';
        if (flushed) { st.fullAiResponse += flushed; sendEvent({ text: flushed }); }
      } else if (event.event === 'on_chain_end' && event.name === 'generator') {
        const output = data?.output;
        const modelMsg = output?.messages?.[0];
        const rawMsgText = typeof modelMsg?.content === 'string' ? modelMsg.content : '';
        // 가짜 숫자 인용 제거는 **맨 대괄호에만** 적용한다 — Gemini 도 groundingSupports 기반
        // 실제 링크 [1](url)을 심으므로(gemini-citations.ts) 뒤에 '('가 오면 남긴다(OpenAI 링크 보존).
        const cleaned = output?.provider === 'openai'
          ? rawMsgText.replace(/(.)\1{49,}/g, '$1$1$1')
          : stripCitations(rawMsgText.replace(/(.)\1{49,}/g, '$1$1$1').replace(/`?json:drug`?\s*블록은\s*생성(?:하지\s*마세요|할\s*수\s*없습니다)[.]?\s*/g, '').replace(/\[MFDS_NOT_FOUND\][^\n]*/g, ''));
        // SMILES 생성 루프로 닫히지 않은·비정상적으로 긴 블록은 보내지도 저장하지도 않는다(smiles-guard.ts)
        const guarded = dropBrokenSmilesBlocks(cleaned);
        if (guarded.dropped) { st.turn.smilesDropped = (st.turn.smilesDropped ?? 0) + guarded.dropped; console.warn(`[smiles-guard] 깨진 json:smiles 블록 ${guarded.dropped}개 제거 | model: ${st.turn.model ?? '-'} | intent: ${st.detectedIntent}`); }
        const msgText = guarded.text;
        if (msgText && !st.fullAiResponse) {
            st.fullAiResponse = msgText;
            // 조각으로 미리 나간 글이 있으면 완성본(인용 번호·카드 고정·깨진 블록 제거)과 다를 때만 바꿔 끼운다
            if (st.previewText) { if (msgText !== st.previewText) sendEvent({ replaceText: msgText }); st.previewText = ''; }
            else sendEvent({ text: msgText });
        }
        else if (!msgText && st.previewText && !st.fullAiResponse) { sendEvent({ replaceText: '' }); st.previewText = ''; }
        // **고정된 카드는 스트리밍과 별개로 보낸다.**
        // Gemini 는 산문을 토큰 단위로 흘려 st.fullAiResponse 를 먼저 채운다. 카드는 그 뒤
        // langchain-path 의 pinCardToProse 가 **최종 메시지**에 붙이므로, 위 `!st.fullAiResponse`
        // 조건에 걸려 최종 메시지가 버려지면 카드만 화면에 도달하지 않는다(OpenAI 는 이 경로로
        // 스트리밍하지 않아 증상이 없다).
        // 카드는 도구 출력으로 고정된 값이라 산문과 중복되지 않는다 — 블록만 이어 붙인다.
        else {
            const missing = pendingCardBlocks(msgText, st.fullAiResponse, st.detectedIntent);
            if (missing.length) {
                const block = '\n\n' + missing.join('\n\n') + '\n';
                st.fullAiResponse += block; sendEvent({ text: block });
            }
        }
        /**
         * 출력 사후 검증 — 틀린 "오늘" 단정에 정정 한 줄을 덧붙인다(TODO §5-a 구조 후보 ①).
         *
         * **세 경로가 모두 지나는 유일한 자리다.** SDK·OpenAI 는 위에서 완성본을 보냈고,
         * LangChain 은 `on_chat_model_stream` 으로 토큰을 이미 흘렸다 — 어느 쪽이든 이 시점의
         * `st.fullAiResponse` 가 **사용자가 실제로 본 본문**이다. generator 안에 세 번 넣는 대신 한 번만 넣는다.
         *
         * 카드 덧붙이기 **뒤**에 둔다 — 정정은 마지막 줄이어야 읽힌다.
         *
         * 주의: `lcCitationBuffer` 보류분은 LangGraph 종료(아래 분기)에서 flush 되므로, 인용
         * 마커가 청크 경계에 걸린 턴에서는 정정 뒤에 `[1](url)` 조각이 한 번 더 붙을 수 있다.
         * 보류분은 마커 조각뿐이라 본문 의미에는 영향이 없다.
         */
        const todayCheck = checkTodayClaim(st.fullAiResponse, new Date(), timeZone);
        if (todayCheck.note) {
            console.warn('[today-guard] 오늘을 틀리게 단정:', todayCheck.wrong.join(', '), '| tz:', timeZone, '| intent:', st.detectedIntent);
            st.fullAiResponse += todayCheck.note;
            sendEvent({ text: todayCheck.note });
        }
        const gm = modelMsg?.response_metadata?.groundingMetadata || modelMsg?.additional_kwargs?.groundingMetadata;
        if (gm?.groundingChunks) {
          const sources = gm.groundingChunks.map((c: any) => c.web ? { title: c.web.title, uri: c.web.uri } : null).filter(Boolean);
          if (sources.length > 0) { let added = false; sources.forEach((s: any) => { if (!st.allSources.some((e: any) => e.uri === s.uri)) { st.allSources.push(s); added = true; } }); if (added) sendEvent({ sources: st.allSources }); }
        }
        const stateSources: any[] = output?.groundingSources || [];
        if (stateSources.length > 0) { let added = false; stateSources.forEach((s: any) => { if (s?.uri && !st.allSources.some((e: any) => e.uri === s.uri)) { st.allSources.push(s); added = true; } }); if (added) sendEvent({ sources: st.allSources }); }
      } else if (event.event === 'on_tool_end' && ['pharmacyTool', 'hospitalTool', 'vetTool', 'lawTool', 'movieTool', 'weatherTool'].includes(event.name)) {
        // law_search는 카드 fast-pass지만 law_qa는 같은 도구 결과를 선택 모델이 설명문으로
        // 합성해야 한다. 중간 json:law를 먼저 스트리밍하면 fullAiResponse가 채워져 generator의
        // 최종 설명이 억제되므로, 합성 intent에서는 도구 블록을 사용자 채널로 보내지 않는다.
        if (event.name === 'lawTool' && st.detectedIntent === 'law_qa') return;
        const rawOutput = data?.output;
        const toolOutput: string = typeof rawOutput === 'string' ? rawOutput : typeof rawOutput?.content === 'string' ? rawOutput.content : Array.isArray(rawOutput?.content) ? rawOutput.content.map((c: any) => (typeof c === 'string' ? c : c?.text ?? '')).join('') : '';
        const blockType = event.name === 'hospitalTool' ? 'hospital' : event.name === 'vetTool' ? 'vet' : event.name === 'lawTool' ? 'law' : event.name === 'movieTool' ? 'movie' : event.name === 'weatherTool' ? 'weather' : 'pharmacy';
        // weatherTool은 멀티 도시 시 json:weather 블록을 여러 개 반환 → 전역 매칭으로 모두 스트리밍.
        const blockMatches = toolOutput.match(new RegExp(`\`\`\`json:${blockType}\\n[\\s\\S]*?\\n\`\`\``, 'g'));
        /**
         * **빈 카드는 여기서 먼저 보내지 않는다.**
         * 카드를 선전송하면 st.fullAiResponse 가 채워져 "이미 답을 보냈다" 는 신호가 되고,
         * `on_chain_end generator` 에서 `msgText && !st.fullAiResponse` 가 false 가 돼 빈 카드 복구 산문이 버려진다
         * (위 `law_qa` 예외와 같은 이유) → DEV_260902
         *
         * 결과가 없으면 카드에는 보여줄 게 없고 생성기가 질문에 답해야 한다. 그 최종 메시지에
         * `pinCardToProse` 가 카드를 붙여 오므로 카드도 잃지 않는다 — 산문 토큰이 먼저 흐르는
         * Gemini 경로에서는 아래 `pendingCardBlocks` 가 붙인다.
         */
        if (blockMatches && cardHasResults(toolOutput)) {
          // 날씨는 각 카드 아래에 카드와 같은 데이터로 만든 한 줄 설명을 둔다(weather-summary.ts) — fast-pass 라 산문이 없다.
          const body = blockType === 'weather' ? interleaveWeatherSummaries(blockMatches, lang) : blockMatches.join('\n\n');
          const jsonBlock = '\n' + body + '\n\n';
          st.fullAiResponse += jsonBlock; sendEvent({ text: jsonBlock });
        }
      } else if (event.event === 'on_tool_end' && ['search_web', 'search_drug_info'].includes(event.name)) {
        const rawOutput = data?.output;
        const toolOutput: string = typeof rawOutput === 'string' ? rawOutput : typeof rawOutput?.content === 'string' ? rawOutput.content : Array.isArray(rawOutput?.content) ? rawOutput.content.map((c: any) => (typeof c === 'string' ? c : c?.text ?? '')).join('') : '';
        const urlBlockMatch = toolOutput.match(/\[WEB_SOURCE_URLS\]\n([\s\S]+?)(?:\n\n|$)/);
        if (urlBlockMatch) { let added = false; urlBlockMatch[1].split('\n').forEach((line: string) => { const [url, ...tp] = line.split(' | '); const title = tp.join(' | ').trim() || url; if (url?.startsWith('http') && !st.allSources.some((e: any) => e.uri === url)) { st.allSources.push({ title, uri: url }); added = true; } }); if (added) sendEvent({ sources: st.allSources }); }
      } else if (event.event === 'on_chain_end' && event.name === 'LangGraph') {
        // 웹 출처는 칩이 바로 보이게 본문보다 먼저 보냈다 — 답이 쓰지 않은 것은 여기서 뺀다
        const unused = st.webRefs.filter(r => !st.fullAiResponse.includes(`](${r.uri})`));
        if (unused.length) { st.allSources = st.allSources.filter((s: any) => !unused.some(u => u.uri === s.uri)); sendEvent({ sources: st.allSources }); }
        const finalOutput = data?.output;
        const finalMessages: any[] = finalOutput?.messages || [];
        for (const msg of finalMessages) {
          const msgType = msg._getType?.() ?? msg.getType?.() ?? msg.type;
          if (msgType === 'tool') {
            const content = typeof msg.content === 'string' ? msg.content : '';
            const urlBlockMatch = content.match(/\[WEB_SOURCE_URLS\]\n([\s\S]+?)(?:\n\n|$)/);
            if (urlBlockMatch) { let added = false; urlBlockMatch[1].split('\n').forEach((line: string) => { const [url, ...tp] = line.split(' | '); const title = tp.join(' | ').trim() || url; if (url?.startsWith('http') && !st.allSources.some((e: any) => e.uri === url)) { st.allSources.push({ title, uri: url }); added = true; } }); if (added) sendEvent({ sources: st.allSources }); }
          }
        }
        // 약 카드의 식약처 상세 페이지도 출처로 — 두 공급자 모두 여기서 최종 본문을 갖고 있다. 웹 출처에 식약처가 있으면 생략
        const stateFinal: any[] = finalOutput?.groundingSources || [];
        const finalSources: any[] = [...stateFinal, ...drugCardSources(st.fullAiResponse, [...st.allSources, ...stateFinal])];
        if (finalSources.length > 0) { let added = false; finalSources.forEach((s: any) => { if (s?.uri && !st.allSources.some((e: any) => e.uri === s.uri)) { st.allSources.push(s); added = true; } }); if (added) sendEvent({ sources: st.allSources }); }
      }
    };

    const trackingEvent = (data: any) => {
        // 내부 전용 — 생성기가 실제 모델·검색 판정을 알린다. 클라이언트 SSE 로 새지 않게 여기서 끊는다
        if (data?.turnMeta) { Object.assign(st.turn, data.turnMeta); return; }
        if (Array.isArray(data?.webRefs)) {
            st.webRefs = data.webRefs;
            st.allSources.push(...st.webRefs.filter(r => !st.allSources.some((s: any) => s.uri === r.uri)));
            sendEvent({ sources: st.allSources });
            return;
        }
        if (typeof data?.turnRetry === 'string') { (st.turn.retries ??= []).push(data.turnRetry); return; }
        // GPT 스트리밍 조각 — 미리보기로만 보낸다(저장·최종 본문은 generator 끝에서)
        if (typeof data?.textDelta === 'string') {
            if (data.textDelta && !st.fullAiResponse) {
                st.previewRaw += data.textDelta;
                // 출처 링크를 뺀 화면 글이 앞서 보낸 것에 이어질 때만 그 차이를 보낸다(덜 온 링크는 보류)
                // 미리 찾은 웹 근거의 번호는 흐를 때부터 링크로 — 끝의 완성본과 같은 모양이라 번호가 뒤늦게 바뀌지 않는다
                const settled = previewWithoutSourceLinks(st.previewRaw);
                const shown = st.webRefs.length ? linkWebMarkers(settled, st.webRefs[0].citationNumber - 1, st.webRefs) : settled;
                if (shown.length > st.previewText.length && shown.startsWith(st.previewText)) {
                    sendEvent({ text: shown.slice(st.previewText.length) });
                    st.previewText = shown;
                }
            }
            return;
        }
        if (data?.text) {
            // Gemini SDK 는 완성본을 이 콜백으로 한 번에 보낸다 — 같은 정리를 여기서도(smiles-guard.ts)
            const guarded = dropBrokenSmilesBlocks(data.text);
            if (guarded.dropped) { st.turn.smilesDropped = (st.turn.smilesDropped ?? 0) + guarded.dropped; console.warn(`[smiles-guard] 깨진 json:smiles 블록 ${guarded.dropped}개 제거 | model: ${st.turn.model ?? '-'} | intent: ${st.detectedIntent}`); data = { ...data, text: guarded.text }; }
            if (!data.text) return;
            st.fullAiResponse += data.text;
        }
        sendEvent(data);
    };

    return { handle, trackingEvent, state: st };
}
