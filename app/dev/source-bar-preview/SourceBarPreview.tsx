'use client';

import { useEffect, useRef, useState, useMemo } from 'react';
import ChatArea from '../../../components/ChatArea';
import { Role } from '../../../types';
import SourceBar from '../../../components/SourceBar';
import SourcePreviewSheet from '../../../components/SourcePreviewSheet';
import SourcePreviewPopover from '../../../components/SourcePreviewPopover';
import { isMobilePreviewViewport } from '../../../lib/source-meta';
import type { GroundingSource, Language } from '../../../types';

// 표본 — 실제 답변에서 나오는 모양만 흉내 낸다(제목 자리에 도메인이 오는 Gemini grounding 링크 포함). 사용자 데이터 아님
const G = (title: string, n?: number): GroundingSource => ({ title, uri: `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${encodeURIComponent(title)}`, ...(n ? { citationNumber: n } : {}) });
const D = (title: string, uri: string, n?: number): GroundingSource => ({ title, uri, ...(n ? { citationNumber: n } : {}) });
const TEN = ['kosis.kr', 'bok.or.kr', 'yna.co.kr', 'hankyung.com', 'chosun.com', 'mk.co.kr', 'namu.wiki', 'kostat.go.kr', 'reuters.com', 'medium.com'];

const CASES: { id: string; note: string; sources: GroundingSource[]; showKinds?: boolean }[] = [
    { id: 'one', note: '1개 — 칩', sources: [G('kosis.kr', 1)] },
    { id: 'two', note: '2개 — 칩', sources: [G('yna.co.kr', 1), G('hankyung.com', 2)] },
    { id: 'two-long', note: '2개 — 긴 한국어·영문 제목(칩 제목 150px 자름)', sources: [
        D('2026년 하반기 소비자물가 동향 및 향후 전망에 관한 보고서', 'https://www.example.go.kr/report/2026/cpi-outlook', 1),
        D('Global Semiconductor Supply Chain Outlook for the Second Half of 2026', 'https://www.example-research.com/semiconductor-outlook-2026-h2'),
    ] },
    { id: 'two-kinds', note: '2개 — 출처 성격 태그(차트 답변)', sources: [G('kostat.go.kr', 1), G('yna.co.kr', 2)], showKinds: true },
    { id: 'three', note: '3개 — 접힌 바(접힘 기준)', sources: [G('kosis.kr', 1), G('yna.co.kr', 2), G('namu.wiki')] },
    { id: 'ten', note: '10개 — 접힌 바 · 시트 스크롤', sources: TEN.map((t, i) => G(t, i < 6 ? i + 1 : undefined)) },
    { id: 'ten-kinds', note: '10개 — 성격 태그 + "공식 n"', sources: TEN.map((t, i) => G(t, i < 6 ? i + 1 : undefined)), showKinds: true },
    { id: 'long-domain', note: '3개 — 긴 도메인(시트 줄바꿈)', sources: [
        G('very-long-subdomain-name.statistics.example-government-agency.go.kr', 1), G('another.extremely-long-domain-name-for-testing.co.kr', 2), G('short.kr'),
    ] },
];

const INLINE_PREVIEW_SOURCES: GroundingSource[] = [
    {
        title: 'Models | OpenAI Developers',
        uri: 'https://developers.openai.com/api/docs/models',
        citationNumber: 1,
        cited: true,
    },
    {
        title: 'Models | OpenAI Developers',
        uri: 'https://developers.openai.com/api/docs/models#choosing-a-model',
        citationNumber: 2,
        cited: true,
        snippet: "If you're not sure where to start, use GPT-6.3 Astra, our flagship model for complex reasoning and coding. Choose GPT-6.2 Sol to balance intelligence and cost, or GPT-6 Luna for cost-sensitive, high-volume workloads.",
    },
    G('chosun.com', 3),
    {
        title: '2026년 하반기 소비자물가 동향 및 향후 전망에 관한 장기 정책 연구 보고서(파비콘 실패 폴백 확인)',
        uri: 'https://nonexistent-favicon-test-host.invalid/report/2026',
        citationNumber: 4,
        cited: true,
    },
];

type Box = { tag: string; w: number; h: number };
const TOUCH_MIN = 44;


export default function SourceBarPreview() {
    const [dark, setDark] = useState(false);
    const [lang, setLang] = useState<Language>('ko');
    const [forceMobileSheet, setForceMobileSheet] = useState(true);
    const [previewSource, setPreviewSource] = useState<GroundingSource | null>(null);
    const [hoverPreview, setHoverPreview] = useState<{ source: GroundingSource; rect: DOMRect } | null>(null);
    const [openAllSignal, setOpenAllSignal] = useState(0);
    const hoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [boxes, setBoxes] = useState<Record<string, Box[]>>({});

    const clearHoverTimers = () => {
        if (hoverOpenTimerRef.current) { clearTimeout(hoverOpenTimerRef.current); hoverOpenTimerRef.current = null; }
        if (hoverCloseTimerRef.current) { clearTimeout(hoverCloseTimerRef.current); hoverCloseTimerRef.current = null; }
    };
    const scheduleOpenHover = (source: GroundingSource, el: HTMLElement, delayMs: number) => {
        clearHoverTimers();
        const rect = el.getBoundingClientRect();
        if (delayMs === 0) { setHoverPreview({ source, rect }); return; }
        hoverOpenTimerRef.current = setTimeout(() => setHoverPreview({ source, rect }), delayMs);
    };
    const scheduleCloseHover = () => {
        clearHoverTimers();
        hoverCloseTimerRef.current = setTimeout(() => setHoverPreview(null), 160);
    };
    useEffect(() => () => clearHoverTimers(), []);
    const [vw, setVw] = useState(0);
    const root = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const html = document.documentElement;
        const before = html.classList.contains('dark');
        html.classList.toggle('dark', dark);
        return () => { html.classList.toggle('dark', before); };
    }, [dark]);

    // 칩·바의 실제 렌더 크기 — 터치 목표(44px) 미달을 바로 보이게
    useEffect(() => {
        const measure = () => {
            setVw(window.innerWidth);
            const out: Record<string, Box[]> = {};
            root.current?.querySelectorAll<HTMLElement>('[data-case]').forEach(el => {
                out[el.dataset.case!] = [...el.querySelectorAll<HTMLElement>(':scope > a, :scope > button')].map(n => {
                    const r = n.getBoundingClientRect();
                    return { tag: n.tagName === 'A' ? '칩' : '바', w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
                });
            });
            setBoxes(out);
        };
        measure();
        const t = setTimeout(measure, 300); // favicon 로드 뒤
        window.addEventListener('resize', measure);
        return () => { clearTimeout(t); window.removeEventListener('resize', measure); };
    }, [lang, dark]);

    const [streaming, setStreaming] = useState(false);
    const [streamTick, setStreamTick] = useState(0);
    useEffect(() => {
        if (!streaming) return;
        const timer = setInterval(() => setStreamTick(n => n + 1), 500);
        return () => clearInterval(timer);
    }, [streaming]);
    const fixtureMessages = useMemo(() => [{ id: 'source-regression', role: Role.MODEL, timestamp: 0,
        content: '실제 인용 칩 [1](https://developers.openai.com/api/docs/models) · [2](https://developers.openai.com/api/docs/models#choosing-a-model). 일반 [링크](https://example.com). ' + (streamTick ? `스트리밍 갱신 ${streamTick}` : ''),
        groundingSources: INLINE_PREVIEW_SOURCES }], [streamTick]);
    return (
        <div ref={root} className="min-h-screen bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 p-4 sm:p-8">
            <section className="mb-8" data-testid="actual-message-preview">
                <h2 className="font-semibold mb-2">실제 ChatMessage · 스크롤/포커스 검증</h2>
                <button type="button" className="border rounded-lg px-3 py-2 mb-2" onClick={() => setStreaming(v => !v)}>스트리밍 모의: {streaming ? 'ON' : 'OFF'}</button>
                <main data-chat-scroll-container className="h-80 overflow-y-auto border rounded-xl p-4">
                    <div className="h-72" aria-hidden="true" />
                    <ChatArea language={lang} userProfile={{ name: 'Preview', avatarUrl: '' }}
                        isTyping={streaming} loadingStatus={null} onEdit={() => {}}
                        messages={fixtureMessages} />
                    <div className="h-72" aria-hidden="true" />
                </main>
            </section>
            <h1 className="text-lg font-bold mb-1">출처 바 미리보기 — 실측용</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                고정 표본으로 칩(1~2개)·접힌 바(3개 이상)·시트를 그린다. 바를 누르면 시트가 열린다. 개발자 도구에서 375·390·430·1280px 로 바꿔 본다. 로그인 없이 열린다(dev 전용).
            </p>
            <div className="flex flex-wrap items-center gap-3 mb-6 text-xs">
                <button type="button" onClick={() => setDark(d => !d)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/20">{dark ? '라이트로' : '다크로'}</button>
                {(['ko', 'en', 'es', 'fr'] as Language[]).map(l => (
                    <button key={l} type="button" onClick={() => setLang(l)} className={`px-3 py-1.5 rounded-lg border ${lang === l ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-slate-300 dark:border-white/20'}`}>{l}</button>
                ))}
                <button
                    type="button"
                    onClick={() => setForceMobileSheet(v => !v)}
                    className={`px-3 py-1.5 rounded-lg border ${forceMobileSheet ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' : 'border-slate-300 dark:border-white/20'}`}
                >
                    모바일 시트 강제: {forceMobileSheet ? 'ON' : 'OFF (폭/터치 자동)'}
                </button>
                <span className="text-slate-500 dark:text-slate-400">화면 폭 {vw}px</span>
            </div>

            <section className="mb-10 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.03] p-4 sm:p-5">
                <h2 className="text-sm font-bold mb-1">인라인 숫자 인용 칩 미리보기 (모바일 미니 바텀시트 · PC Hover 팝오버)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    PC에서는 숫자 칩에 마우스를 올리면 테마 팝오버가 뜨고, 모바일(또는 강제 ON)에서는 탭하면 미니 바텀시트가 열립니다. ① 발췌문 없음(OpenAI) ② 발췌문 3줄 자름 ③ Gemini 리다이렉트 도메인 보정 ④ 긴 제목·파비콘 실패(지구본 폴백).
                </p>
                <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200 mb-4">
                    2026년 12월 15일 기준 공식 모델 안내에는 GPT-6.3 Astra, GPT-6.2 Sol, GPT-6 Luna 등이 올라와 있습니다.
                    {INLINE_PREVIEW_SOURCES.map(src => (
                        <a
                            key={src.citationNumber}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            onMouseEnter={e => {
                                if (!isMobilePreviewViewport()) scheduleOpenHover(src, e.currentTarget, 180);
                            }}
                            onMouseLeave={() => {
                                if (!isMobilePreviewViewport()) scheduleCloseHover();
                            }}
                            onFocus={e => {
                                if (!isMobilePreviewViewport()) scheduleOpenHover(src, e.currentTarget, 0);
                            }}
                            onBlur={() => {
                                if (!isMobilePreviewViewport()) scheduleCloseHover();
                            }}
                            onClick={e => {
                                if (forceMobileSheet || isMobilePreviewViewport()) {
                                    e.preventDefault();
                                    clearHoverTimers();
                                    setHoverPreview(null);
                                    setPreviewSource(src);
                                }
                            }}
                            className="relative -top-0.5 mx-0.5 inline-flex min-w-5 h-5 items-center justify-center rounded-md border border-primary-300/70 dark:border-primary-500/40 bg-primary-50 dark:bg-primary-500/10 px-1 text-[10px] font-bold leading-none text-primary-700 dark:text-primary-300 no-underline hover:bg-primary-100 dark:hover:bg-primary-500/20"
                        >
                            {src.citationNumber}
                        </a>
                    ))}
                    {' '}
                    (대조용{' '}
                    <a
                        href="https://developers.openai.com/api/docs/models"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-600 dark:text-primary-400 hover:underline font-medium"
                    >
                        일반 Markdown 링크
                    </a>
                    는 미리보기 없이 이동)
                </p>
                <div className="flex flex-wrap gap-2">
                    <SourceBar sources={INLINE_PREVIEW_SOURCES} language={lang} openAllSignal={openAllSignal} />
                </div>
                <SourcePreviewSheet
                    source={previewSource}
                    language={lang}
                    totalCount={INLINE_PREVIEW_SOURCES.length}
                    onClose={() => setPreviewSource(null)}
                    onOpenAll={() => setOpenAllSignal(n => n + 1)}
                />
                <SourcePreviewPopover
                    source={hoverPreview?.source ?? null}
                    anchorRect={hoverPreview?.rect ?? null}
                    language={lang}
                    totalCount={INLINE_PREVIEW_SOURCES.length}
                    onMouseEnter={clearHoverTimers}
                    onMouseLeave={scheduleCloseHover}
                    onClose={() => { clearHoverTimers(); setHoverPreview(null); }}
                    onOpenAll={() => setOpenAllSignal(n => n + 1)}
                />
            </section>
            {CASES.map(c => (
                <section key={c.id} className="mb-8">
                    <h2 className="text-sm font-semibold mb-2">{c.note}</h2>
                    {/* ChatMessage 의 출처 줄과 같은 감싸개 */}
                    <div data-case={c.id} className="flex flex-wrap gap-2">
                        <SourceBar sources={c.sources} language={lang} showKinds={c.showKinds} />
                    </div>
                    <div className="mt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {(boxes[c.id] ?? []).map((b, i) => (
                            <span key={i} className={`mr-3 ${b.h < TOUCH_MIN ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                {b.tag}{i + 1} {b.w}×{b.h}{b.h < TOUCH_MIN ? ` (높이 < ${TOUCH_MIN})` : ''}
                            </span>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}
