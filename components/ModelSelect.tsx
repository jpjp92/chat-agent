import { useEffect, useRef, useState } from 'react';
import type { Language } from '../types';
import { CHAT_MODEL_OPTIONS, CHAT_MODEL_SECTIONS, pickLabel, type ChatModelId } from '../src/lib/models';

const modelColors: Record<string, { accent: string; name: string; highlight: string }> = {
  gemini: { accent: 'text-sky-800 dark:text-sky-300', name: 'text-sky-700 dark:text-sky-300', highlight: 'from-sky-100 to-indigo-50 dark:from-sky-400/15 dark:to-indigo-400/5' },
  openai: { accent: 'text-violet-800 dark:text-violet-300', name: 'text-violet-700 dark:text-violet-300', highlight: 'from-violet-100 to-fuchsia-50 dark:from-violet-400/15 dark:to-fuchsia-400/5' },
  legacy: { accent: 'text-slate-600 dark:text-slate-300', name: 'text-slate-800 dark:text-white/90', highlight: 'from-slate-100 to-slate-50 dark:from-white/10 dark:to-white/5' },
};

interface ModelSelectProps {
  language: Language;
  selectedModel: ChatModelId;
  onModelChange: (model: ChatModelId) => void;
  opensDown: boolean;
  alignStart?: boolean;
}

export default function ModelSelect({ language, selectedModel, onModelChange, opensDown, alignStart }: ModelSelectProps) {
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [modelMenuMaxH, setModelMenuMaxH] = useState<number>();
  const selectedModelOption = CHAT_MODEL_OPTIONS.find(option => option.id === selectedModel) ?? CHAT_MODEL_OPTIONS[0];
  const mobileAccent = selectedModelOption.section === 'gemini'
    ? 'text-sky-800 dark:text-sky-200/80'
    : selectedModelOption.section === 'openai'
      ? 'text-violet-800 dark:text-violet-200/80'
      : 'text-slate-700 dark:text-slate-300';
  const mobileGradient = selectedModelOption.section === 'gemini'
    ? 'from-sky-700 to-indigo-600 dark:from-sky-200 dark:to-indigo-300'
    : selectedModelOption.section === 'openai'
      ? 'from-violet-700 to-fuchsia-700 dark:from-violet-200 dark:to-fuchsia-300'
      : 'from-slate-700 to-slate-500 dark:from-slate-200 dark:to-slate-400';
  // 입력창 칩은 배경 없이 옅은 글자색만 — 진한 칩이 전송 버튼보다 눈에 띄었다(DEV_261218 §8). 공급사 구분은 색으로 남긴다
  const inputAccent = selectedModelOption.section === 'gemini'
    ? 'text-sky-600 dark:text-sky-200/80'
    : selectedModelOption.section === 'openai'
      ? 'text-violet-600 dark:text-violet-200/80'
      : 'text-slate-500 dark:text-slate-300';
  const modelStyle = `bg-transparent hover:bg-slate-200/40 dark:hover:bg-white/5 ${alignStart ? mobileAccent : inputAccent}`;

  useEffect(() => {
    if (!isModelMenuOpen) return;
    function closeOutside(event: PointerEvent) {
      if (!modelMenuRef.current?.contains(event.target as Node)) setIsModelMenuOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [isModelMenuOpen]);

  return (
    <div ref={modelMenuRef} className="relative min-w-0">
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const space = opensDown ? window.innerHeight - r.bottom : r.top;
          setModelMenuMaxH(Math.max(120, Math.min(304, space - 16)));
          setIsModelMenuOpen(prev => !prev);
        }}
        aria-expanded={isModelMenuOpen}
        title={pickLabel(selectedModelOption.label, language)}
        className={`flex max-w-full items-center gap-1 rounded-full px-2 py-1.5 transition ${modelStyle}`}
      >
        <span className={`truncate ${alignStart ? `bg-gradient-to-r bg-clip-text text-transparent text-[15px] font-bold tracking-tight ${mobileGradient}` : 'text-xs font-semibold sm:text-[13px]'}`}>{pickLabel(selectedModelOption.label, language)}</span>
        <i className={`fa-solid fa-chevron-down text-[10px] opacity-65 transition-transform ${isModelMenuOpen ? 'rotate-180' : ''}`}></i>
      </button>
      {isModelMenuOpen && (
        <div style={{ maxHeight: modelMenuMaxH }} className={`model-menu-scrollbar absolute w-60 sm:w-64 max-h-[min(19rem,60vh)] overflow-y-auto overscroll-contain bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-white/10 py-1 z-50 ${opensDown ? 'top-full mt-2' : 'bottom-full mb-2'} ${alignStart ? 'left-0 max-w-[calc(100vw-4.25rem)]' : 'right-0 max-w-[calc(100vw-2rem)]'}`}>
          {CHAT_MODEL_SECTIONS.map((section, sectionIndex) => {
            const { accent, name, highlight } = modelColors[section.id] ?? modelColors.legacy;
            return (
              <div key={section.id} className={sectionIndex > 0 ? 'border-t border-slate-100 dark:border-white/10' : ''}>
                <div className={`flex items-center gap-1.5 px-4 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[0.12em] ${accent}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {pickLabel(section.label, language)}
                </div>
                {CHAT_MODEL_OPTIONS.filter(option => option.section === section.id).map(option => (
                  <button type="button" key={option.id} aria-pressed={selectedModel === option.id}
                    onClick={() => { onModelChange(option.id); setIsModelMenuOpen(false); }}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      selectedModel === option.id ? `bg-gradient-to-r ${highlight}` : 'hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}>
                    <span className="min-w-0">
                      {/* 이름도 회사 색 — 입력창의 모델 이름과 같은 색이라 목록에서 회사가 한눈에 갈린다(12-21) */}
                      <span className={`block text-sm font-semibold ${name}`}>{pickLabel(option.label, language)}</span>
                      <span className="mt-0.5 block text-[10px] font-medium tracking-wide text-slate-600 dark:text-slate-400 sm:text-xs">{pickLabel(option.description, language)}</span>
                    </span>
                    {selectedModel === option.id && <i className={`fa-solid fa-check shrink-0 ${accent}`} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
