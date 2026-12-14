'use client';

import { useRef, useState, type FormEvent } from 'react';

const histories = ['이차방정식 근의 요인', '함수 그래프에서 꼭짓점 읽기', '삼각함수 사인·코사인 비교', '절댓값 함수 그래프의 특징', '광진구 내과 진료 정보'];
const languages = ['한국어', 'English', 'Español', 'Français'];
const quickActions = [
    { icon: 'cloud-sun', label: '오늘 날씨', prompt: '오늘 서울 날씨를 알려줘' },
    { icon: 'film', label: '오늘 볼 영화', prompt: '오늘 볼 만한 영화를 알려줘' },
    { icon: 'newspaper', label: '최신 뉴스', prompt: '오늘 주요 뉴스를 요약해줘' },
];

function Icon({ name }: { name: string }) {
    return <i className={`fa-solid fa-${name} w-4 text-center`} aria-hidden="true" />;
}

export default function HomePreview() {
    const [collapsed, setCollapsed] = useState(false);
    const [navigationOpen, setNavigationOpen] = useState(false);
    const [search, setSearch] = useState(false);
    const [query, setQuery] = useState('');
    const [draft, setDraft] = useState('');
    const [message, setMessage] = useState('');
    const [file, setFile] = useState('');
    const [model, setModel] = useState('GPT-6 luna');
    const [dark, setDark] = useState(true);
    const [language, setLanguage] = useState(languages[0]);
    const [name, setName] = useState('J Park');
    const [guest, setGuest] = useState(false);
    const [edit, setEdit] = useState(false);
    const account = useRef<HTMLDialogElement>(null);
    const editor = useRef<HTMLInputElement>(null);
    const attachment = useRef<HTMLInputElement>(null);
    const image = useRef<HTMLInputElement>(null);
    const initials = guest ? 'G' : name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    const muted = dark ? 'text-slate-400' : 'text-slate-600';
    const panel = dark ? 'border-white/10 bg-[#151a33]' : 'border-indigo-100 bg-white';
    const hover = dark ? 'hover:bg-white/[0.08]' : 'hover:bg-indigo-50';
    const row = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${hover}`;
    const modelStyle = model === 'Gemini'
        ? (dark ? 'from-sky-400/15 to-indigo-400/5 text-sky-200' : 'from-sky-100 to-indigo-50 text-sky-900')
        : (dark ? 'from-violet-400/15 to-fuchsia-400/5 text-violet-200' : 'from-violet-100 to-fuchsia-50 text-violet-900');

    function newChat() {
        setMessage('');
        setDraft('');
        setFile('');
        setNavigationOpen(false);
        editor.current?.focus();
    }

    function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!draft.trim() && !file) return;
        setMessage([draft.trim(), file].filter(Boolean).join(' · '));
        setDraft('');
        setFile('');
    }

    return (
        <div lang="ko" className={`flex h-dvh overflow-hidden ${dark ? 'bg-[#090e23] text-slate-100' : 'bg-[#f5f6fe] text-slate-900'}`}>
            {navigationOpen && <button type="button" aria-label="사이드바 닫기" onClick={() => setNavigationOpen(false)}
                className="fixed inset-0 z-20 bg-black/50 md:hidden" />}
            <aside aria-label="채팅 사이드바" className={`fixed inset-y-0 left-0 z-30 w-[min(86vw,19rem)] flex-col border-r p-3
                ${panel} ${navigationOpen ? 'flex' : 'hidden'} md:static md:z-auto md:flex ${collapsed ? 'md:w-[4.5rem]' : 'md:w-[17rem] lg:w-[18rem]'}`}>
                <div className="mb-4">
                    <button type="button" className={`${row} md:hidden`} onClick={() => setNavigationOpen(false)} aria-label="사이드바 닫기">
                        <Icon name="xmark" />
                    </button>
                    <button type="button" className={`${row} hidden md:flex`} onClick={() => { setCollapsed(!collapsed); setSearch(false); }}
                        aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'} title={collapsed ? '사이드바 펼치기' : '사이드바 접기'}>
                        <Icon name="bars" />
                    </button>
                    <button type="button" className={row} onClick={newChat} aria-label="새 채팅" title="새 채팅">
                        <Icon name="pen-to-square" /><span className={collapsed ? 'md:hidden' : ''}>새 채팅</span>
                    </button>
                    <button type="button" className={`${row} ${muted}`} onClick={() => { setCollapsed(false); setSearch(!search); }}
                        aria-label="채팅 검색" aria-expanded={search} title="채팅 검색">
                        <Icon name="magnifying-glass" /><span className={collapsed ? 'md:hidden' : ''}>채팅 검색</span>
                    </button>
                    {search && <input autoFocus aria-label="최근 기록 검색" placeholder="최근 기록 검색" value={query}
                        onChange={event => setQuery(event.target.value)} className={`mt-2 w-full rounded-lg border bg-transparent p-2 text-sm ${panel}`} />}
                </div>
                <div className={`min-h-0 flex-1 overflow-y-auto ${collapsed ? 'md:invisible' : ''}`}>
                    <h2 className={`px-3 pb-2 text-xs font-medium ${muted}`}>최근 기록</h2>
                    {histories.filter(title => !search || title.includes(query.trim())).map(title => (
                        <button key={title} type="button" className={row} onClick={() => { setMessage(title); setNavigationOpen(false); }}>
                            <Icon name="comment" /><span className="truncate">{title}</span>
                        </button>
                    ))}
                </div>
                <div className={`mt-3 border-t pt-3 ${dark ? 'border-white/10' : 'border-indigo-100'}`}>
                    <button type="button" className={`${row} px-1`} aria-haspopup="dialog" aria-label="계정과 설정"
                        title="계정과 설정" onClick={() => { setEdit(false); account.current?.showModal(); }}>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-violet-300 font-semibold text-slate-950">{initials}</span>
                        <span className={`min-w-0 flex-1 truncate font-medium ${collapsed ? 'md:hidden' : ''}`}>{guest ? '게스트' : name}</span>
                        <span className={`${muted} ${collapsed ? 'md:hidden' : ''}`}><Icon name="ellipsis" /></span>
                    </button>
                </div>
            </aside>

            <main className={`flex min-w-0 flex-1 flex-col overflow-y-auto
                ${dark ? 'bg-[radial-gradient(ellipse_at_55%_42%,#202765_0%,#101638_48%,#090e23_85%)]' : 'bg-[radial-gradient(ellipse_at_55%_42%,#e9e7ff_0%,#f5f6fe_70%)]'}`}>
                <header className="grid shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center px-3 pt-3 md:hidden">
                    <button type="button" className="h-11 rounded-xl" onClick={() => setNavigationOpen(true)} aria-label="사이드바 열기"><Icon name="bars" /></button>
                    <span className="text-center text-sm font-semibold">AXVI Agent</span>
                    <button type="button" className="h-11 rounded-xl" onClick={newChat} aria-label="새 채팅"><Icon name="pen-to-square" /></button>
                </header>
                <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:px-8">
                    {message ? (
                        <p className={`mb-6 max-w-[85%] self-end break-words rounded-2xl border px-4 py-3 text-sm ${panel}`}>{message}</p>
                    ) : (
                        <h1 className={`mb-8 text-center text-[clamp(1.65rem,5vw,3.4rem)] font-bold tracking-tight
                            ${dark ? 'text-violet-200' : 'text-indigo-900'}`}>무엇을 도와드릴까요?</h1>
                    )}
                    <form onSubmit={send} className={`flex flex-wrap items-center gap-2 rounded-3xl border p-2 shadow-lg shadow-indigo-950/10 sm:flex-nowrap ${panel}`}>
                        <button type="button" onClick={() => attachment.current?.click()} aria-label="파일 첨부"
                            className={`h-10 w-10 shrink-0 rounded-xl ${hover}`}><Icon name="plus" /></button>
                        <input ref={editor} className="min-w-0 flex-1 bg-transparent px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                            aria-label="메시지" placeholder="무엇이든 물어보세요" value={draft} onChange={event => setDraft(event.target.value)} />
                        <button type="submit" aria-label="보내기" disabled={!draft.trim() && !file}
                            className="ml-auto h-10 w-10 shrink-0 rounded-full bg-indigo-600 text-white disabled:opacity-60 sm:order-last"><Icon name="arrow-up" /></button>
                        <select aria-label="모델" value={model} onChange={event => setModel(event.target.value)}
                            className={`ml-2 w-full rounded-lg border bg-gradient-to-r px-2 py-1 text-xs font-semibold sm:ml-0 sm:w-auto ${panel} ${modelStyle}`}>
                            <option className={panel}>GPT-6 luna</option><option className={panel}>Gemini</option>
                        </select>
                        <input ref={attachment} type="file" hidden onChange={event => setFile(event.target.files?.[0]?.name ?? '')} />
                        <input ref={image} type="file" accept="image/*" hidden onChange={event => setFile(event.target.files?.[0]?.name ?? '')} />
                    </form>
                    {file && <p role="status" className={`mt-2 truncate text-sm ${muted}`}>{file}</p>}
                    {!message && <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {quickActions.map(action => <button type="button" key={action.label}
                            className={`flex items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-sm ${panel} ${hover}`}
                            onClick={() => { setDraft(action.prompt); editor.current?.focus(); }}>
                            <Icon name={action.icon} />{action.label}
                        </button>)}
                        <button type="button" onClick={() => image.current?.click()}
                            className={`flex items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-sm ${panel} ${hover}`}>
                            <Icon name="image" />이미지 분석
                        </button>
                    </div>}
                </div>
            </main>

            <dialog ref={account} aria-labelledby="preview-account-title"
                onClick={event => { if (event.target === event.currentTarget) account.current?.close(); }}
                className={`fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border px-4 pb-6 pt-4
                    backdrop:bg-black/45 md:bottom-20 md:left-3 md:right-auto md:w-64 md:rounded-2xl md:p-3 ${panel} ${dark ? 'text-slate-100' : 'text-slate-900'}`}>
                <div className="mb-2 flex items-center gap-3 px-2 py-1">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-violet-300 font-semibold text-slate-950">{initials}</span>
                    <h2 id="preview-account-title" className="min-w-0 flex-1 truncate font-semibold">{guest ? '게스트' : name}</h2>
                    <button type="button" onClick={() => account.current?.close()} className={`h-9 w-9 rounded-lg ${hover}`} aria-label="계정 메뉴 닫기">
                        <Icon name="xmark" />
                    </button>
                </div>
                {!guest && <button type="button" className={row} onClick={() => setEdit(!edit)}><Icon name="user-pen" />프로필 편집</button>}
                {edit && !guest && <label className="mb-2 block px-3 text-sm">표시 이름
                    <input autoFocus value={name} onChange={event => setName(event.target.value)} maxLength={36}
                        className={`mt-1 w-full rounded-lg border px-2 py-1 ${panel}`} />
                </label>}
                <label className={row}><Icon name="globe" /><span className="flex-1">언어</span>
                    <select aria-label="언어" className={`max-w-[7rem] rounded-md border px-1 py-1 text-xs ${panel}`}
                        value={language} onChange={event => setLanguage(event.target.value)}>
                        {languages.map(label => <option key={label}>{label}</option>)}
                    </select>
                </label>
                <button type="button" className={row} onClick={() => setDark(!dark)}>
                    <Icon name={dark ? 'moon' : 'sun'} /><span className="flex-1">테마</span><span className={muted}>{dark ? '다크' : '라이트'}</span>
                </button>
                <div className={`mt-2 border-t pt-2 ${dark ? 'border-white/10' : 'border-indigo-100'}`}>
                    <button type="button" className={row} onClick={() => { setGuest(!guest); account.current?.close(); }}>
                        <Icon name={guest ? 'right-to-bracket' : 'right-from-bracket'} />{guest ? '로그인' : '로그아웃'}
                    </button>
                </div>
            </dialog>
        </div>
    );
}
