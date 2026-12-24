import React, { useState, useMemo } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import type { GroundingSource, Language } from '../../types';
import type { SourcePreview } from './useSourcePreview';
import { CHIP, PAPER_ICON, PAPER_TONE, WEB_TONE } from './PaperNumber';
import { resolveSourceDisplay, sourceHref } from '../../lib/source-meta';
import { relatedTitle } from '../SourcePreviewList';
import type { CiteRef } from '../../utils/citeGroups';

const NO_CITES: readonly GroundingSource[] = [];

// 클립보드 — 보안 컨텍스트가 아니면 textarea 폴백
export const copyTextToClipboard = async (text: string, setCopiedState: (v: boolean) => void) => {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(true);
      setTimeout(() => setCopiedState(false), 2000);
      return;
    } catch (err) {
      console.error('Clipboard API failed', err);
    }
  }
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand('copy');
    textArea.remove();
    setCopiedState(true);
    setTimeout(() => setCopiedState(false), 2000);
  } catch (err) {
    console.error('Fallback clipboard failed', err);
  }
};

/**
 * 코드블록 렌더러 — react-markdown 의 `pre` 슬롯.
 *
 * 모듈 레벨에 둔다: 렌더마다 새로 만드는 객체 안에 있으면 함수 정체성이 바뀌어 react-markdown 이
 * 서브트리를 다시 마운트하고 `copied` 상태가 초기화된다(스트리밍 중 Copy 가 바로 풀림) → DEV_260817
 */
const CodeBlock: React.FC<any> = ({ children }) => {
  // children.props.className에서 언어 추출 (예: language-python)
  const language = children?.props?.className?.replace('language-', '') || 'code';
  const codeContent = Array.isArray(children?.props?.children)
    ? children.props.children.join('')
    : children?.props?.children || '';
  const [copied, setCopied] = useState(false);

  const copyToClipboard = () => {
    if (!codeContent) return;
    copyTextToClipboard(codeContent, setCopied);
  };

  return (
    <div className="group relative my-8 rounded-2xl overflow-hidden border border-slate-200/50 dark:border-white/5 shadow-lg bg-[#0d1117]">
      {/* 코드 헤더 */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#161b22]/50 border-b border-white/5 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <i className="fa-solid fa-code text-[10px] text-slate-500"></i>
          <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{language}</span>
        </div>
        <button
          onClick={copyToClipboard}
          className="p-1.5 rounded-md hover:bg-white/10 transition-colors flex items-center gap-1.5 text-slate-400 hover:text-white"
        >
          <i className={`fa-solid ${copied ? 'fa-check text-emerald-500' : 'fa-copy'} text-[11px]`}></i>
          <span className="text-[10px] font-bold uppercase tracking-tight">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {/* 코드 본문 */}
      <div className="text-[13px] sm:text-[14px] font-mono leading-relaxed selection:bg-blue-500/30">
        <SyntaxHighlighter
          language={language}
          style={vscDarkPlus}
          customStyle={{
            margin: 0,
            padding: '1rem',
            backgroundColor: 'transparent',
            borderRadius: 0,
          }}
          codeTagProps={{
            style: {
              fontFamily: 'inherit',
              fontSize: 'inherit',
            }
          }}
        >
          {String(codeContent).replace(/\n$/, '')}
        </SyntaxHighlighter>
      </div>
    </div>
  );
};

/**
 * react-markdown 슬롯별 렌더러. 메모해 둔다 — 객체가 렌더마다 바뀌면 react-markdown 이 본문 전체를 다시 그린다.
 * 인용 번호 링크(`a`)만 출처 미리보기 상태를 쓴다.
 */
export const useMarkdownComponents = (language: Language, sp: Pick<SourcePreview, 'validSources' | 'popoverId' | 'citationHandlers'>, paperCites: readonly GroundingSource[] = NO_CITES) => {
  const { validSources, popoverId, citationHandlers } = sp;
  return useMemo(() => {
    const find = ([n, uri]: CiteRef) => [...validSources, ...paperCites].find(item => item.uri === uri && item.citationNumber === n);
    const kindOf = (source: GroundingSource | undefined) => source?.isPaper
      ? { ko: '논문', en: 'Paper', es: 'Artículo', fr: 'Article' }[language]
      : { ko: '출처', en: 'Source', es: 'Fuente', fr: 'Source' }[language];
    const chipBase = 'relative -top-0.5 mx-0.5 no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
    const toneOf = (paper: boolean) => paper ? `${PAPER_TONE} hover:bg-teal-100 dark:hover:bg-teal-400/20` : WEB_TONE;
    const previewProps = (source: GroundingSource | undefined, siblings: readonly GroundingSource[]) => source
      ? { 'aria-haspopup': 'dialog' as const, 'aria-expanded': false, 'aria-controls': popoverId, ...citationHandlers(source, siblings) } : {};
    const citeChip = (ref: CiteRef, siblings: readonly GroundingSource[], props: object = {}) => {
      const source = find(ref);
      return (
        <a key={ref[1]} href={source ? sourceHref(source) : ref[1]} target="_blank" rel="noopener noreferrer"
          aria-label={`${kindOf(source)} ${ref[0]}${source ? `: ${resolveSourceDisplay(source).title}` : ''}`}
          {...previewProps(source, siblings)} className={`${chipBase} ${CHIP} ${toneOf(!!source?.isPaper)}`} {...props}>
          {source?.isPaper && PAPER_ICON}{ref[0]}
        </a>
      );
    };
    return ({
    // 본문 이미지는 약 후보 표의 로고·알약 사진뿐이다 — 원본 크기(최대 200KB 사진)로 표가 늘어나지 않게 작게 고정
    img: ({ alt, src }: { alt?: string; src?: string }) => (
      <img src={src} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer"
        className={`inline-block align-middle my-0 rounded ${alt === '마크' ? 'h-5 w-auto' : 'h-12 w-auto max-w-[72px] object-contain'}`} />
    ),
    h1: ({ ...props }) => <h1 className="text-xl font-bold mb-4 mt-2 text-slate-900 dark:text-white" {...props} />,
    h2: ({ ...props }) => <h2 className="text-lg font-bold mb-3 mt-4 text-slate-800 dark:text-slate-100" {...props} />,
    h3: ({ ...props }) => <h3 className="text-base font-bold mb-2 mt-4 text-slate-800 dark:text-slate-200" {...props} />,
    p: ({ ...props }) => <p className="mb-4 last:mb-0 leading-relaxed text-[15px] sm:text-[16px]" style={{ overflowWrap: 'anywhere' }} {...props} />,
    ul: ({ ...props }) => <ul className="list-disc ml-5 mb-4 space-y-2" {...props} />,
    ol: ({ ...props }) => <ol className="list-decimal ml-5 mb-4 space-y-2" {...props} />,
    // `break-all` 은 쓰지 않는다 — 넘치지 않아도 아무 글자에서나 끊어 단어가 한 글자씩 갈라진다.
    // 긴 URL·해시처럼 진짜 끊어야 하는 경우는 옆의 `overflowWrap: 'anywhere'` 가 넘칠 때만 끊는다.
    li: ({ ...props }) => <li className="pl-1 text-slate-700 dark:text-slate-300" style={{ overflowWrap: 'anywhere' }} {...props} />,
    strong: ({ ...props }) => <strong className="font-bold text-slate-900 dark:text-white" {...props} />,
    em: ({ ...props }) => <em className="italic text-slate-700 dark:text-slate-300" {...props} />,
    a: ({ children, href, ...props }: any) => {
      const label = React.Children.toArray(children).join('').trim();
      // 숫자만 적힌 링크는 인용 번호다 — 웹 출처 목록은 답이 끝난 뒤 적용되므로, 그 전에도 칩 모양은 같게 두고 미리보기만 나중에 붙인다
      if (/^\d+$/.test(label) && /^https?:/.test(href ?? '')) return citeChip([Number(label), href], [], props);
      return <a className="text-primary-600 dark:text-primary-400 hover:underline transition-all font-medium" target="_blank" rel="noopener noreferrer" href={href} {...props}>{children}</a>;
    },
    kbd: ({ ...props }) => <kbd className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-1.5 py-0.5 rounded shadow-sm text-[11px] font-sans mx-0.5 font-bold" {...props} />,
    blockquote: ({ ...props }) => <blockquote className="border-l-4 border-slate-200 dark:border-indigo-400/50 pl-4 py-1 my-4 italic text-slate-500 dark:text-white/70" {...props} />,
    hr: () => <hr className="my-8 border-t border-slate-200 dark:border-white/5" />,
    code: ({ children, className, ...props }: any) => {
      const isInline = !className || !className.includes('language-');
      return (
        <code
          className={isInline
            ? "bg-slate-100 dark:bg-[#2a2a2c] px-1.5 py-0.5 rounded-md text-[0.9em] font-mono font-medium text-primary-700 dark:text-primary-400 border border-slate-200 dark:border-white/5 mx-0.5"
            : "block text-inherit font-mono"
          }
          {...props}
        >
          {children}
        </code>
      );
    },
    pre: CodeBlock,
    table: ({ children }: any) => (
      <div className="my-4 sm:my-8 rounded-2xl border border-slate-200/50 dark:border-white/5 shadow-sm table-scrollbar" style={{ maxHeight: '400px', overflowX: 'auto', overflowY: 'auto' }}>
        {/* keep-all: 한국어는 word-break:normal 에서 음절마다 줄을 바꿀 수 있어, 표가 열을 최소 폭으로
            접으면 단어 중간이 끊긴다. keep-all 은 공백에서만 끊는다 — 단어 하나가 칸보다 길면 열이 그만큼
            넓어지고, 넘치면 바깥 div 가 가로 스크롤한다. */}
        <table className="min-w-full text-left border-collapse" style={{ wordBreak: 'keep-all', overflowWrap: 'normal' }}>{children}</table>
      </div>
    ),
    thead: ({ children }: any) => <thead className="bg-slate-50/50 dark:bg-white/[0.02] border-b border-slate-200/50 dark:border-white/5">{children}</thead>,
    th: ({ children }: any) => <th className="px-3 py-2 sm:px-4 sm:py-3.5 font-black text-slate-700 dark:text-slate-200 border-r border-slate-100 dark:border-white/5 last:border-r-0 text-[10px] sm:text-[11px] uppercase tracking-widest bg-slate-50/50 dark:bg-white/[0.02] whitespace-nowrap">{children}</th>,
    // `td` 는 줄바꿈을 허용한다 — nowrap 이면 긴 셀 하나가 표 전체를 가로 스크롤로 만들어
    // 모바일에서 나머지 열이 화면 밖으로 밀린다(프롬프트의 "셀 ≤12단어" 규칙만으로는 못 막는다).
    // `th` 는 nowrap 유지 — 헤더는 짧고, 헤더가 접히면 열 폭 기준이 흔들린다.
    // 숫자 정렬은 `tabular-nums` 가 잡는다.
    td: ({ children }: any) => <td className="px-3 py-2 sm:px-4 sm:py-3.5 text-slate-600 dark:text-slate-300 border-b border-slate-50 dark:border-white/5 border-r border-slate-50 dark:border-white/5 last:border-r-0 group-last:border-b-0 text-[12px] sm:text-[14px] leading-snug sm:leading-relaxed align-middle tabular-nums">{children}</td>,
    tr: ({ children }: any) => <tr className="group border-b border-slate-50 dark:border-white/5 last:border-b-0 hover:bg-slate-50/30 dark:hover:bg-white/[0.01] transition-colors">{children}</tr>,
    // 한 자리에 붙은 출처는 한 칩(누르면 같은 목록) — 둘은 `3, 4`, 셋부터 첫 번호 +나머지 수(utils/citeGroups.ts)
    'cite-group': (props: Record<string, unknown>) => {
      const refs = JSON.parse(String(props['data-cites'] ?? '[]')) as CiteRef[];
      const known = refs.map(find).filter((x): x is GroundingSource => !!x);
      const first = find(refs[0]);
      const pair = refs.length === 2;
      const restHasWeb = refs.slice(1).some(ref => !find(ref)?.isPaper);
      return (
        <button type="button" disabled={!known.length} {...previewProps(known[0], known)}
          aria-label={`${relatedTitle(language, refs.length)}: ${refs.map(ref => `${kindOf(find(ref))} ${ref[0]}`).join(', ')}`}
          className={`${chipBase} ${CHIP} ${toneOf(!!first?.isPaper)}`}>
          {first?.isPaper && PAPER_ICON}{refs[0][0]}
          {pair && ','}
          <span className={`inline-flex items-center gap-0.5 ${pair ? 'ml-0.5' : 'ml-1'} ${first?.isPaper && restHasWeb ? 'text-primary-700 dark:text-primary-300' : ''} ${pair && !first?.isPaper && !restHasWeb ? 'text-teal-800 dark:text-teal-200' : ''}`}>
            {pair ? <>{!first?.isPaper && !restHasWeb && PAPER_ICON}{refs[1][0]}</> : `+${refs.length - 1}`}
          </span>
        </button>
      );
    },
    });
  }, [validSources, paperCites, language, popoverId, citationHandlers]);
};
