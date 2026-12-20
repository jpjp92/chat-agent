import React from 'react';

/** ▶/❚❚ 한 버튼. 이름이 재생/일시정지로 바뀌므로 aria-pressed 는 두지 않는다(둘 다 쓰면 "일시정지, 눌림"으로 겹쳐 읽힌다) */
export const PlaybackButton: React.FC<{ playing: boolean; onToggle: () => void; playLabel: string; pauseLabel: string }> = ({ playing, onToggle, playLabel, pauseLabel }) => (
    <button type="button" onClick={onToggle} aria-label={playing ? pauseLabel : playLabel} title={playing ? pauseLabel : playLabel}
        className="flex-shrink-0 grid place-items-center w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-slate-200 dark:border-white/10 text-indigo-500 hover:bg-slate-50 dark:hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-indigo-500">
        <i className={`fa-solid ${playing ? 'fa-pause' : 'fa-play'} text-[11px] sm:text-xs`} aria-hidden />
    </button>
);
