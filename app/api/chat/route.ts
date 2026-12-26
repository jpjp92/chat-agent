import { NextRequest, after } from 'next/server';
import { createRouteClient, unauthorized, isAuthError } from '../../../lib/supabase/route';
import { AUTH_REQUIRED } from '../../../lib/limits';
import { chatFamilyOf, consumeChatQuota, refundChatQuota, QUOTA_REACHED_ERROR } from '../../../server/chat-quota';
import { getSystemInstruction } from '../../../server/agent/prompt';
import { hasVideoPart } from '../../../server/agent/video-turn';
import { toLangName, pickByLang, type LangName } from '../../../server/agent/lang';
import { compileAgentGraph } from '../../../server/agent/graph';
import { resolveChatModel } from '../../../server/models';
import { isDailyQuotaError, isAllKeysDailyExhausted } from '../../../server/config';
import { runWithTurnSignal } from '../../../server/turn-abort';
import { runWithKeyTier } from '../../../server/key-tier';
import { saveUsage } from '../../../server/model-usage-store';
import { createUsageBag, runWithUsage } from '../../../server/model-usage';
import { HumanMessage } from '@langchain/core/messages';
import { buildHistoryMessages, deriveLastTurnSearched, deriveLastTurnSourceLabels, deriveLastTurnCutOff } from '../../../server/agent/history';
import { classifyChatError, type ChatErrorType } from '../../../server/chat-error-policy';
import { sanitizeActiveCards, sanitizeCardContexts } from '../../../server/agent/card-tool-output';
import { createStreamDispatch, type DispatchState } from '../../../server/agent/stream-dispatch';
import { weatherQuickAnswer } from '../../../server/agent/weather-answer';
import { weatherExtraAnswer } from '../../../server/agent/weather-extra';
import { fastPassWeatherCards } from '../../../server/agent/weather-answer-prompt';
import type { WeatherLang } from '../../../lib/weather-labels';
import { logTurn, errLogFields } from '../../../server/agent/turn-log';
import { countSourceKinds } from '../../../lib/source-kind';
import { traceCallbacks, flushTraces, tracingEnabled, attachTurnMeta } from '../../../server/agent/tracing';
import { installProcessGuard } from '../../../server/process-guard';
import { fillPageMeta, needsPageMeta } from '../../../server/source-page-meta';
import { createMessageSaver, dbErrorCode, withOptionalColumns } from '../../../server/chat-message-save';
import { uploadedPaths } from '../../../server/attachment-files';

installProcessGuard();

export const runtime = 'nodejs';
// 함수 최대 실행 시간. 플랫폼(Hobby, fluid compute) 기본값·최대값이 모두 300s 다 → DEV_260808 §9
// 비용: fluid 는 Active CPU 과금이라 Gemini 응답을 기다리는 I/O 구간은 CPU 로 잡히지 않는다.
// 폭주 방지는 이 값이 아니라 generator 의 per-call 타임아웃이 맡는다.
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
// 서울 리전 고정: law.go.kr 등 한국 API 접근성·지연 개선 (기본 iad1 → icn1)
export const preferredRegion = 'icn1';

// 분류(ChatErrorType)마다 문구가 있어야 한다 — 키를 타입으로 묶어 이름이 어긋나면 컴파일에서 걸린다
const CHAT_ERRORS: Record<ChatErrorType, Record<string, string>> = {
  rate_limit:      { ko: '요청이 많아 잠시 지연되고 있습니다. 잠시 후 다시 시도해주세요.', en: 'Too many requests. Please try again in a moment.', es: 'Demasiadas solicitudes. Por favor, inténtelo de nuevo en un momento.', fr: 'Trop de requêtes. Veuillez réessayer dans un instant.' },
  daily_exhausted: { ko: '오늘의 API 사용량이 모두 소진되었습니다. 내일 다시 이용해주세요.', en: 'Daily API quota has been exhausted. Please try again tomorrow.', es: 'La cuota diaria de API se ha agotado. Por favor, inténtelo mañana.', fr: 'Le quota API journalier est épuisé. Veuillez réessayer demain.' },
  openai_quota:    { ko: 'GPT 토큰 할당량이 모두 소진되었습니다. 나중에 다시 시도해주세요.', en: 'The GPT token quota has been exhausted. Please try again later.', es: 'La cuota de tokens de GPT se ha agotado. Inténtelo de nuevo más tarde.', fr: 'Le quota de jetons GPT est épuisé. Veuillez réessayer plus tard.' },
  unavailable:     { ko: '서버가 일시적으로 불안정합니다. 잠시 후 다시 시도해주세요.', en: 'Server temporarily unavailable. Please try again shortly.', es: 'Servidor temporalmente no disponible. Por favor, inténtelo de nuevo.', fr: 'Serveur temporairement indisponible. Veuillez réessayer.' },
  auth:            { ko: '인증 오류가 발생했습니다. 관리자에게 문의해주세요.', en: 'Authentication error. Please contact the administrator.', es: 'Error de autenticación. Por favor, contacte al administrador.', fr: "Erreur d'authentification. Veuillez contacter l'administrateur." },
  safety:          { ko: '안전 정책에 의해 응답이 차단되었습니다. 질문을 다르게 표현해보세요.', en: 'Response blocked by safety policy. Please rephrase your question.', es: 'Respuesta bloqueada por política de seguridad. Reformule su pregunta.', fr: 'Réponse bloquée par la politique de sécurité. Reformulez votre question.' },
  generic:         { ko: '응답 생성 중 문제가 발생했습니다. 다시 시도해주세요.', en: 'Failed to generate a response. Please try again.', es: 'Error al generar la respuesta. Por favor, inténtelo de nuevo.', fr: 'Échec de la génération de la réponse. Veuillez réessayer.' },
};

export async function POST(req: NextRequest) {
  // 응답(스트림)이 끝난 뒤 남은 추적을 보낸다 — 응답을 기다리게 하지 않고, 서버리스가 멈추기 전에 마저 보낸다
  // 턴 ID — LangSmith 루트 run ID·[turn]·chat_messages 를 잇는다. 서버가 만들고 클라이언트 값은 받지 않는다(PLAN_TRACE_ID_261108)
  const traceId = crypto.randomUUID();
  if (tracingEnabled()) after(() => flushTraces(undefined, traceId));
  // 스트림을 열기 전에 인증을 확인한다. SSE 는 헤더가 나간 뒤 상태코드를 바꿀 수 없다.
  // 메시지 저장은 이 user-scoped 클라이언트로만 하며, RLS 가 세션 소유권을 강제한다.
  const db = createRouteClient(req);
  if (!db) return unauthorized();
  // 메시지 저장은 응답을 막지 않는다. 스트림이 닫힌 뒤 남은 저장을 여기서 마저 끝낸다(빠른 실패·URL 실패 경로)
  const saver = createMessageSaver({ traceId, insert: withOptionalColumns((row) => db.from('chat_messages').insert(row)) });
  after(() => saver.settle());

  // 회원 전용(PLAN_MEMBERS_ONLY_261222) — 게스트(옛 익명 세션)는 LLM 을 부르기 전에 401.
  // is_guest 는 컬럼 레벨 GRANT 로 사용자가 쓸 수 없다. 하루 한도는 아래 consumeChatQuota 가 센다.
  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('id, is_guest, plan')
    .maybeSingle();

  if (profileError) {
    // 토큰 위조/만료(PGRST301)는 401. 그 외(마이그레이션 미적용 등)는 500 —
    // DB 에러를 401로 위장하면 원인이 인증 문제로 오인된다.
    if (isAuthError(profileError)) return unauthorized();
    console.error('[Chat API] Profile gate error', { traceId, code: dbErrorCode(profileError) });
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
  // 프로필 없음 = 공개 anon 키를 Bearer 로 보낸 요청(유효 JWT·role=anon → RLS 로 빈 결과).
  // 통과시키면 게스트 한도를 우회한다. 정상 유저는 가입 트리거로 항상 행이 있다.
  if (!profile) return unauthorized();
  if (profile.is_guest !== false) return Response.json({ error: 'Login required', reason: AUTH_REQUIRED }, { status: 401 });

  const encoder = new TextEncoder();
  const { prompt, history, language, attachment, attachments, webContent, session_id, model, timeZone, movieContext, activeCards, cardContexts, streamText, lateSources } = await req.json();
  // 클라이언트 문자열을 그대로 공급자 API에 넘기지 않는다. 등록된 채팅 모델만 허용한다.
  // 허용 목록 밖 → 기본값, 퇴역 모델(3.7) → 후속 모델(3.8).
  const finalModel = resolveChatModel(model);
  const publicLang = (['ko', 'en', 'es', 'fr'].includes(language)) ? language : 'ko';

  // 하루 한도 — 사용자가 고른 모델의 계열로 한 턴 차감(스트림 열기 전 — 429 를 상태코드로 돌려줄 수 있게).
  // 서버 오류로 답을 못 받은 턴은 finally 에서 되돌린다(■ 로 멈춘 턴은 센다)
  const family = chatFamilyOf(finalModel);
  const quota = await consumeChatQuota(db, family, traceId, profile.plan);
  if (!quota.allowed) {
    if (quota.reason === 'quota') return Response.json({ error: QUOTA_REACHED_ERROR, family, used: quota.used, limit: quota.limit }, { status: 429 });
    if (quota.reason === 'unavailable') return Response.json({ error: 'Quota check unavailable' }, { status: 503 });
    return Response.json({ error: 'Login required', reason: AUTH_REQUIRED }, { status: 401 });
  }

  // 회원은 유료 키 먼저(PLAN_GEMINI_PAID_FIRST_261004 §2-1). 무료 키로 넘어가지 않는 건 GEMINI_PAID_ONLY 스위치(server/config.ts).
  // start 는 생성자 안에서 동기 호출되므로 생성을 감싸면 그래프 실행 전체가 이 등급을 물려받는다.
  const keyTier = 'paid-first';
  // 응답 중지(■)·연결 끊김 — 모델 호출까지 이어 생성을 멈추고, 그때까지 나간 본문만 저장한다(PLAN_STOP_RESPONSE_261218)
  const stop = new AbortController();
  const onClientAbort = () => stop.abort();
  req.signal.addEventListener('abort', onClientAbort, { once: true });
  // 모델 사용량 — 답이 끝난 뒤 하루 합계에 더한다
  const usage = createUsageBag(family);
  after(() => saveUsage(usage));
  const stream = runWithUsage(usage, () => runWithKeyTier(keyTier, () => runWithTurnSignal(stop.signal, () => new ReadableStream({
    cancel() { stop.abort(); },
    async start(controller) {
      // [turn] 로그 — 종료 경로마다 결과만 정하고 finally 에서 한 번 남긴다(PLAN_TURN_LOG_261105)
      const turnStartedAt = Date.now();
      let turnOutcome: 'ok' | 'empty' | 'error' | 'url_fetch_failed' | 'stopped' | 'cut_off' = 'ok';
      let turnErr: unknown;
      let saveMs: number | undefined;
      let turnState: DispatchState | null = null;
      let firstTextMs: number | undefined;
      let pageMetaJob: Promise<void> | null = null;
      const sendEvent = (data: any) => {
        if (firstTextMs === undefined && typeof data?.text === 'string' && data.text) firstTextMs = Date.now() - turnStartedAt;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch {}
      };

      // 중지된 턴 — 받은 본문이 있을 때만 저장(빈 답 행을 남기지 않는다)
      const saveStopped = async (text: string, sources: any[]) => {
        turnOutcome = 'stopped';
        if (text && session_id) {
          const saveStartedAt = Date.now();
          await saver.save('assistant', { session_id, content: text, grounding_sources: sources.length > 0 ? sources : null, end_state: 'stopped' });
          saveMs = Date.now() - saveStartedAt;
        }
      };

      const heartbeatInterval = setInterval(() => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify({ heartbeat: true })}\n\n`)); } catch {}
      }, 8000);

      // 언어 표현 매핑은 server/agent/lang.ts 한 곳에서만 한다.
      const langName = toLangName(language);
      const supportedMimeTypes = ['image/', 'video/', 'audio/', 'application/pdf'];

      // 히스토리 → LangChain 메시지 (역할 표기·미디어 창 규칙은 server/agent/history.ts)
      const contents = buildHistoryMessages(history);

      const ytRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:shorts\/|[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
      const urlRegex = /(https?:\/\/[^\s\)]+)/g;
      const promptUrls = prompt.match(urlRegex) || [];
      const promptYtMatch = prompt.match(ytRegex);
      let isYoutubeRequest = false, isYoutubeFromPrompt = false, ytMatch = null;
      if (promptUrls.length > 0) {
        ytMatch = promptYtMatch; isYoutubeRequest = !!ytMatch; isYoutubeFromPrompt = isYoutubeRequest;
      } else {
        ytMatch = (webContent && webContent.match(ytRegex)) || (history.findLast((m: any) => m.role === 'user' && m.content.match(ytRegex))?.content?.match(ytRegex));
        isYoutubeRequest = !!ytMatch; isYoutubeFromPrompt = false;
      }

      const humanMessageParts: any[] = [{ type: 'text', text: prompt }];
      const hasTranscript = webContent && webContent.includes('[TRANSCRIPT]');
      const hasVideoSummary = webContent && webContent.includes('[VIDEO_ANALYSIS_SUMMARY');
      if (isYoutubeFromPrompt && !hasTranscript && !hasVideoSummary) {
        humanMessageParts.push({ fileData: { fileUri: `https://www.youtube.com/watch?v=${ytMatch![1]}`, mimeType: 'video/mp4' } });
      }

      const allAttachments = attachments && Array.isArray(attachments) ? attachments : (attachment ? [attachment] : []);
      const processedAttachments = [];
      for (const att of allAttachments) {
        if (att?.data && att.mimeType) {
          const isSupported = supportedMimeTypes.some(t => att.mimeType.startsWith(t));
          if (!isSupported) continue;
          processedAttachments.push(att);
          const isPublicUrl = att.data.startsWith('http');
          if (isPublicUrl) {
            // 이미지는 image_url(SDK가 http 이미지 fetch 지원), 그 외(영상/오디오/PDF)는 실제 mimeType을
            // 단 fileData로 — image_url로 감싸면 sdk-contents가 mime을 image/jpeg로 오추론(영상 분석 실패).
            if (att.mimeType.startsWith('image/')) humanMessageParts.push({ type: 'image_url', image_url: { url: att.data } });
            else humanMessageParts.push({ fileData: { fileUri: att.data, mimeType: att.mimeType } });
          } else {
            const b64 = att.data.includes(',') ? att.data.split(',')[1] : att.data;
            humanMessageParts.push({ type: 'image_url', image_url: { url: `data:${att.mimeType};base64,${b64}` } });
          }
        }
      }
      if (humanMessageParts.length === 0) humanMessageParts.push({ type: 'text', text: prompt });
      contents.push(new HumanMessage({ content: humanMessageParts }));

      // base 는 여기서 만든다 — 영상 분석 지시(2,997자)가 조건부라
      // `isYoutubeRequest` 와 `contents`(영상 fileData 포함)가 정해진 뒤여야 한다.
      // 영상 턴이면 블록이 실리고, 아닌 턴에서는 그 블록만 빠진다(근거는 prompt-video.ts).
      const videoTurn = isYoutubeRequest || hasVideoPart(contents);
      // `sourceTurn` 은 조립이 `[PROVIDED_SOURCE_TEXT]` 를 붙이는 조건과 **같은 값**이어야 한다.
      //    그래서 `enrichedWebContent` 를 여기서 만들고 initialState 에도 이 값을 그대로 넘긴다 —
      //    각자 구하면 프롬프트엔 본문 규칙이 실리는데 본문은 안 붙는 턴이 생긴다.
      const videoUrl = isYoutubeRequest ? `https://www.youtube.com/watch?v=${ytMatch![1]}` : '';
      const enrichedWebContent = isYoutubeRequest ? `URL: ${videoUrl}\n${webContent || ''}` : (webContent || '');
      const systemInstruction = getSystemInstruction(langName, { videoTurn, sourceTurn: !!enrichedWebContent });

      if (session_id) {
        const mainAttachment = allAttachments.length > 0 ? allAttachments[0] : null;
        // 대화를 지울 때 함께 지울 파일들 — 화면용 attachment_url 은 첫 번째만 담는다
        const files = uploadedPaths(allAttachments, profile.id, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
        void saver.save('user', {
          session_id, content: prompt,
          attachment_url: mainAttachment?.storageUrl || (mainAttachment?.data?.startsWith('http') ? mainAttachment.data : (mainAttachment?.mimeType || null)),
          ...(files.length ? { attachment_paths: files } : {}),
        });
      }

      const initialState = {
        messages: contents, webContent: enrichedWebContent, attachments: processedAttachments,
        contextInfo: '', pillData: null, sessionId: session_id || '',
        model: finalModel, timeZone: timeZone || 'Asia/Seoul', nextNode: 'router',
        movieContext: typeof movieContext === 'string' ? movieContext : '',
        activeCards: sanitizeActiveCards(activeCards),
        cardContexts: sanitizeCardContexts(cardContexts),
        // 직전 턴 실제 검색 여부 — 정규식 근사 대신 history의 grounding 출처를 본다(Step 6).
        lastTurnSearched: deriveLastTurnSearched(history),
        lastTurnSourceLabels: deriveLastTurnSourceLabels(history),
        lastTurnCutOff: deriveLastTurnCutOff(history),
      };

      try {
        const exactUrlFetchFailedMatch = enrichedWebContent.match(/\[URL_FETCH_FAILED: ([^\]\n]+)\]/);
        if (exactUrlFetchFailedMatch) {
          const failedUrl = exactUrlFetchFailedMatch[1];
          const msgs: Record<LangName, string> = {
            Korean: `해당 URL의 원문을 가져오지 못했습니다: ${failedUrl}\n\n이 URL은 보안 확인, CAPTCHA, 접근 제한 등으로 서버에서 본문을 읽을 수 없습니다.`,
            English: `I could not retrieve the exact content of this URL: ${failedUrl}\n\nThe page appears to be blocked by security verification, CAPTCHA, or access restrictions.`,
            Spanish: `No pude obtener el contenido exacto de esta URL: ${failedUrl}\n\nLa página parece estar bloqueada.`,
            French: `Je n'ai pas pu récupérer le contenu exact de cette URL : ${failedUrl}\n\nLa page semble bloquée.`,
          };
          const failMsg = pickByLang(msgs, langName);
          turnOutcome = 'url_fetch_failed';
          sendEvent({ text: failMsg });
          sendEvent({ done: true });
          if (session_id) {
            void saver.save('assistant', { session_id, content: failMsg, grounding_sources: null });
          }
          return;
        }

        // 콜백도 디스패치가 만든다. 여기서 따로 만들면 `fullAiResponse` 가 둘로 갈려
        // 이미 나간 본문을 최종 메시지로 다시 보낸다(답이 두 번 찍힘).
        // tz 는 오늘 날짜 사후 검증(today-guard)의 기준 — initialState 와 같은 값을 넘긴다.
        const dispatch = createStreamDispatch(sendEvent, { timeZone: timeZone || 'Asia/Seoul', lang: publicLang as 'ko' | 'en' | 'es' | 'fr' });
        const st = dispatch.state;
        turnState = st;
        // 조각 미리보기(textDelta → 끝에 replaceText)는 그걸 아는 앱에만 — 배포 전에 열어 둔 탭의 옛 앱은 replaceText 를
        // 몰라 정리 전 미리보기(도메인 링크)가 그대로 남았다(12-23 운영). 옛 앱엔 조각을 안 보내 완성본 한 번으로 간다
        const track = streamText === true
            ? dispatch.trackingEvent
            : (data: any) => { if (typeof data?.textDelta === 'string') return; dispatch.trackingEvent(data); };
        const graph = compileAgentGraph(systemInstruction, isYoutubeRequest, track, langName);
        // 추적은 꺼져 있으면 빈 배열 — 켜져 있으면 원문을 걷어내는 추적기(server/agent/tracing.ts)
        const streamEvents = await graph.streamEvents(initialState, { version: 'v2', callbacks: traceCallbacks(), runId: traceId, signal: stop.signal });

        if (isYoutubeFromPrompt) {
          st.allSources.push({ title: 'YouTube Video', uri: `https://www.youtube.com/watch?v=${ytMatch![1]}` });
          sendEvent({ sources: st.allSources });
        }

        // 이벤트 → SSE 프레임 변환은 stream-dispatch.ts 가 한다(하니스가 같은 루프를 태울 수 있게) → DEV_260830 §6.14
        for await (const event of streamEvents) {
          if (stop.signal.aborted) break;
          dispatch.handle(event);
        }
        if (stop.signal.aborted) {
          // 스트리밍 중 멈추면 완성본이 없다 — 화면에 나간 미리보기를 저장한다
          await saveStopped(st.fullAiResponse || st.previewText, st.allSources);
          return;
        }

        // 날씨 카드 뒤 답 — 카드·한 줄만 나간 턴에서만.
        //  · 카드 밖 정보(미세먼지 등)를 같이 물었으면 생성기와 같은 모델이 그 부분만 검색(weather-extra.ts)
        //  · 아니면(또는 검색 실패) 역할 모델이 판단 질문에만 1~2문장(weather-answer.ts) — 검색 실패 땐 "찾아볼까요?" 로 끝난다
        if (st.detectedIntent === 'weather') {
          const cards = fastPassWeatherCards(st.fullAiResponse, publicLang as WeatherLang);
          if (cards) {
            const today = new Date().toLocaleDateString('en-CA', { timeZone: timeZone || 'Asia/Seoul' });
            const extra = st.weatherExtra
              ? await weatherExtraAnswer({ question: prompt, cards, lang: publicLang as WeatherLang, today, extra: st.weatherExtra, model: finalModel })
              : null;
            const answer = extra?.text ?? await weatherQuickAnswer(prompt, cards, publicLang as WeatherLang, today);
            if (answer) { const t = `\n${answer}\n`; st.fullAiResponse += t; sendEvent({ text: t }); }
            if (extra?.sources.length) {
              for (const s of extra.sources) if (!st.allSources.some((e: any) => e.uri === s.uri)) st.allSources.push(s);
              sendEvent({ sources: st.allSources });
            }
          }
        }

        const fullAiResponse = st.fullAiResponse;
        const allSources = st.allSources;

        // 끊긴 답 — 글은 그대로 두고 표시만 한다. 말풍선이 생긴 뒤여야 붙으므로 글을 다 보낸 여기서 알린다
        const cutOff = fullAiResponse ? st.turn.cutOff : undefined;
        if (cutOff) { turnOutcome = 'cut_off'; sendEvent({ cutOff }); }
        let answerSaved = false;
        if (fullAiResponse && session_id) {
          // user 저장이 끝난 뒤 나간다(saver 가 순서를 지킨다). 실패해도 답은 이미 나갔으므로 로그만
          const saveStartedAt = Date.now();
          ({ ok: answerSaved } = await saver.save('assistant', {
            session_id, content: fullAiResponse,
            grounding_sources: allSources.length > 0 ? allSources : null,
            ...(cutOff ? { end_state: cutOff } : {}),
          }));
          saveMs = Date.now() - saveStartedAt;
        } else if (!fullAiResponse) {
          turnOutcome = 'empty';
          console.error('[Chat API] Empty model response', {
            traceId, model: finalModel,
            status: 502,
            code: 'empty_model_response',
          });
          sendEvent({ error: CHAT_ERRORS.generic[publicLang] });
        }

        sendEvent({ done: true });

        // Gemini 출처의 실제 주소·페이지 제목 — 답은 이미 끝났다. 저장한 행만 고친다(RLS 로 본인 행, trace_id 로 이번 턴)
        if (fullAiResponse && allSources.some(needsPageMeta)) {
          pageMetaJob = fillPageMeta({
            sources: allSources, traceId,
            send: (sourceMeta) => { if (lateSources === true) sendEvent({ sourceMeta }); },
            save: (sources) => answerSaved
              ? db.from('chat_messages').update({ grounding_sources: sources }).eq('session_id', session_id).eq('trace_id', traceId).eq('role', 'assistant')
              : Promise.resolve({ error: { code: 'not_saved' } }),
          });
        }

      } catch (error: any) {
        // 중지로 끊긴 호출은 실패가 아니다 — 나간 데까지 저장만
        if (stop.signal.aborted) {
          await saveStopped(turnState?.fullAiResponse || turnState?.previewText || '', turnState?.allSources ?? []);
          return;
        }
        // 원문은 서버 로그에만 남긴다. UI에는 아래 화이트리스트 안내 문구만 보낸다.
        console.error('[Chat API] Model request failed', {
          // 원문은 싣지 않는다 — 입력 일부·모델 출력·URL 이 섞여 온다. 분류 오진은 표지(markers)와 traceId(LangSmith)로 쫓는다
          traceId, model: finalModel, ...errLogFields(error),
        });
        const errorType = classifyChatError(error, {
          geminiDailyQuota: isDailyQuotaError(error) || isAllKeysDailyExhausted(),
        });
        sendEvent({ error: CHAT_ERRORS[errorType][publicLang] });
        turnOutcome = 'error';
        turnErr = error;
      } finally {
        const ts: DispatchState | null = turnState;
        const turnLogFields = logTurn({
          intent: ts?.detectedIntent, intentFrom: ts?.turn.intentFrom,
          provider: ts?.turn.provider, model: ts?.turn.model, requestedModel: finalModel,
          search: ts?.turn.search, needsSearch: ts?.turn.needsSearch, searchBy: ts?.turn.searchBy,
          sources: ts?.allSources.length, sourceKinds: ts ? countSourceKinds(ts.allSources) : null, text: ts?.fullAiResponse ?? '',
          ms: Date.now() - turnStartedAt, routerMs: ts?.turn.routerMs, routerRetries: ts?.turn.routerRetries, saveMs, firstTextMs, outcome: turnOutcome, err: turnErr, traceId, retries: ts?.turn.retries,
          downgradeBy: ts?.turn.downgradeBy, smilesDropped: ts?.turn.smilesDropped, cutOff: ts?.turn.cutOff,
        });
        attachTurnMeta(traceId, turnLogFields);
        // 답을 못 받은 턴(오류·빈 답·URL 읽기 실패)은 한도에서 되돌린다(응답을 막지 않게 뒤에서)
        // 되돌리기: 모델을 부르기 전에 끝난 URL 실패 턴, 또는 오류·빈 답인데 답 글이 하나도 안 나간 턴만 —
        // 스트리밍 조각도 text 로 나가 firstTextMs 가 찍힌다. 일부를 받고 한도는 안 깎이는 길을 막는다
        const noAnswer = turnOutcome === 'url_fetch_failed' || ((turnOutcome === 'error' || turnOutcome === 'empty') && firstTextMs === undefined);
        if (noAnswer && quota.counted) after(() => refundChatQuota(profile.id, family, traceId));
        clearInterval(heartbeatInterval);
        req.signal.removeEventListener('abort', onClientAbort);
        if (pageMetaJob) {
          const job = pageMetaJob;
          after(() => job); // 탭을 닫아도 함수가 멈추기 전에 저장까지 마친다
          // `done` 에서 입력을 푸는 앱만 스트림을 열어 둔다 — 배포 전 탭은 스트림이 닫혀야 입력이 풀린다
          if (lateSources === true) await job;
        }
        try { controller.close(); } catch { /* 취소된 스트림은 이미 닫혀 있다 */ }
      }
    }
  }))));

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
