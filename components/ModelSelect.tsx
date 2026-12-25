import { useEffect, useRef, useState } from 'react';
import type { Language } from '../types';
import { CHAT_MODEL_OPTIONS, CHAT_MODEL_SECTIONS, pickLabel, type ChatModelId } from '../src/lib/models';

// 회사 색은 고른 모델에만 — 목록 전체에 입히면 무엇을 골랐는지가 묻힌다(DEV_261225 §15). 회사 구분은 제목의 점과 글자로만
const modelColors: Record<string, { text: string; dot: string; selected: string }> = {
  gemini: { text: 'text-[#176fad] dark:text-[#8fcbf2]', dot: 'bg-[#176fad] dark:bg-[#8fcbf2]', selected: 'bg-[#edf6fc] dark:bg-[#8fcbf2]/15' },
  openai: { text: 'text-[#7845c2] dark:text-[#cdb4f8]', dot: 'bg-[#7845c2] dark:bg-[#cdb4f8]', selected: 'bg-[#f4effb] dark:bg-[#cdb4f8]/15' },
  legacy: { text: 'text-slate-600 dark:text-slate-300', dot: 'bg-slate-500 dark:bg-slate-300', selected: 'bg-slate-100 dark:bg-white/10' },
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
  const selectedColor = (modelColors[selectedModelOption.section] ?? modelColors.legacy).text;

  useEffect(() => {
    if (!isModelMenuOpen) return;
    function closeOutside(event: PointerEvent) {
      if (!modelMenuRef.current?.contains(event.target as Node)) setIsModelMenuOpen(false);
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsModelMenuOpen(false);
      modelMenuRef.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isModelMenuOpen]);

  return (
    <div ref={modelMenuRef} className="relative min-w-0">
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const space = opensDown ? window.innerHeight - r.bottom : r.top;
          // 상한은 모델 4개 + 회사 제목 2개가 스크롤 없이 들어가는 높이(304 에선 몇 px 모자라 스크롤바가 떴다)
          setModelMenuMaxH(Math.max(120, Math.min(352, space - 16)));
          setIsModelMenuOpen(prev => !prev);
        }}
        aria-expanded={isModelMenuOpen}
        title={pickLabel(selectedModelOption.label, language)}
        className={`flex max-w-full items-center gap-1 rounded-full bg-transparent px-2 py-1.5 transition hover:bg-slate-200/40 dark:hover:bg-white/5 ${selectedColor}`}
      >
        <span className={`truncate font-semibold ${alignStart ? 'text-sm' : 'text-xs sm:text-[13px]'}`}>{pickLabel(selectedModelOption.label, language)}</span>
        <i className={`fa-solid fa-chevron-down text-[10px] opacity-65 transition-transform ${isModelMenuOpen ? 'rotate-180' : ''}`}></i>
      </button>
      {isModelMenuOpen && (
        <div style={{ maxHeight: modelMenuMaxH }} className={`model-menu-scrollbar absolute w-[236px] max-h-[min(22rem,60vh)] overflow-y-auto overscroll-contain rounded-xl border border-slate-200/80 bg-white p-1 shadow-[0_12px_32px_rgba(49,46,129,0.18)] dark:border-transparent dark:bg-[#2f3b6e] dark:shadow-[0_14px_36px_rgba(2,6,23,0.7)] z-50 ${opensDown ? 'top-full mt-2' : 'bottom-full mb-2'} ${alignStart ? 'left-0 max-w-[calc(100vw-4.25rem)]' : 'right-0 max-w-[calc(100vw-2rem)]'}`}>
          {CHAT_MODEL_SECTIONS.map((section, sectionIndex) => {
            const { text, dot, selected } = modelColors[section.id] ?? modelColors.legacy;
            return (
              <div key={section.id} className={sectionIndex > 0 ? 'mt-1 border-t border-slate-100 pt-1 dark:border-white/10' : ''}>
                <div className={`flex items-center gap-1.5 px-2.5 pb-0.5 pt-1.5 text-[10px] font-semibold leading-4 ${text}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
                  {pickLabel(section.label, language)}
                </div>
                {CHAT_MODEL_OPTIONS.filter(option => option.section === section.id).map(option => {
                  const isSelected = selectedModel === option.id;
                  return (
                    <button type="button" key={option.id} aria-pressed={isSelected}
                      onClick={() => { onModelChange(option.id); setIsModelMenuOpen(false); }}
                      className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                        isSelected ? selected : 'hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}>
                      <span className="min-w-0">
                        <span className={`block text-[13px] font-semibold leading-[18px] ${isSelected ? text : 'text-slate-800 dark:text-slate-100'}`}>{pickLabel(option.label, language)}</span>
                        <span className="block text-[11px] leading-4 text-slate-500 dark:text-slate-300">{pickLabel(option.description, language)}</span>
                      </span>
                      {isSelected && <i className={`fa-solid fa-check shrink-0 text-xs ${text}`} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
