import { useId, useRef, useState, type ChangeEvent } from 'react';
import type { Language, UserProfile } from '../types';

interface SidebarAccountProps {
  userProfile: UserProfile;
  onUpdateProfile: (profile: UserProfile) => void;
  showToast: (message: string, type?: 'error' | 'success' | 'info') => void;
  /** 로그인 전(세션 없음) — 회원 전용이라 게스트는 없다 */
  signedOut: boolean;
  /** 오늘 남은 채팅 횟수(계열별) — 한도 없는 계열은 빠진다 */
  quotaLeft?: { gpt?: number; gemini?: number } | null;
  userEmail?: string | null;
  onLogin: () => void;
  onSignOut: () => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
  compact: boolean;
  mobileTrigger?: boolean;
}

const languages = { ko: '한국어', en: 'English', es: 'Español', fr: 'Français' } as const;
/**
 * 프로필 사진 — Google 사진 서버(lh3)는 Referer 가 붙거나 요청이 몰리면 거절해 깨진 아이콘이 남았다 →
 * Referer 를 보내지 않고, 그래도 실패하면 이름 첫 글자.
 */
function Avatar({ src, name, className }: { src?: string; name: string; className: string }) {
  // 실패한 주소를 기억한다 — 사진을 바꾸면(다른 주소) 다시 시도
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return (
      <span aria-hidden="true" className={`${className} inline-flex items-center justify-center bg-gradient-to-br from-indigo-500 to-violet-500 font-semibold text-white`}>
        {(name.trim()[0] ?? '?').toUpperCase()}
      </span>
    );
  }
  // max-w-none — 기본 스타일의 max-width: 100% 가 좁은 버튼(접힌 사이드바) 안에서 사진 폭만 줄여 눌려 보인다
  return <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} className={`${className} max-w-none object-cover`} />;
}

const rowBase = 'flex w-full items-center gap-3 rounded-xl py-2.5 text-left text-sm md:text-[13px] font-medium hover:bg-indigo-100/60 dark:hover:bg-indigo-300/[0.08]';
const row = `${rowBase} px-3`;

export default function SidebarAccount({ userProfile, onUpdateProfile, showToast, signedOut, quotaLeft, userEmail,
  onLogin, onSignOut, language, onLanguageChange, compact, mobileTrigger = false }: SidebarAccountProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const languagesId = `${baseId}-languages`;
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const languageButton = useRef<HTMLButtonElement>(null);
  const languageList = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<UserProfile | null>(null);
  const i18n = {
    ko: {
      accountLabels: ["계정과 설정", "프로필 편집", "언어", "테마", "다크", "라이트", "닫기"],
      displayName: "표시 이름",
      save: "저장",
      cancel: "취소",
      changePhoto: "이미지 변경",
      photoDesc: "정사각형 이미지, 최대 10MB",
      placeholder: "이름을 입력하세요",
      sizeError: "용량 초과 (최대 10MB)",
      signIn: "로그인",
      signOut: "로그아웃",
      guestLabel: "Sign in",
      quotaLabel: "오늘 남은 횟수",
    },
    en: {
      accountLabels: ["Account and settings", "Edit profile", "Language", "Theme", "Dark", "Light", "Close"],
      displayName: "Display Name",
      save: "Save Changes",
      cancel: "Cancel",
      changePhoto: "Change Photo",
      photoDesc: "Square image, max 10MB",
      placeholder: "Enter your name",
      sizeError: "File too large (Max 10MB)",
      signIn: "Sign in",
      signOut: "Sign out",
      guestLabel: "Sign in",
      quotaLabel: "Left today",
    },
    es: {
      accountLabels: ["Cuenta y ajustes", "Editar perfil", "Idioma", "Tema", "Oscuro", "Claro", "Cerrar"],
      displayName: "Nombre",
      save: "Guardar",
      cancel: "Cancelar",
      changePhoto: "Cambiar foto",
      photoDesc: "Imagen cuadrada, máx 10MB",
      placeholder: "Introduce tu nombre",
      sizeError: "Archivo muy grande (Máx 10MB)",
      signIn: "Iniciar sesión",
      signOut: "Cerrar sesión",
      guestLabel: "Sign in",
      quotaLabel: "Restantes hoy",
    },
    fr: {
      accountLabels: ["Compte et paramètres", "Modifier le profil", "Langue", "Thème", "Sombre", "Clair", "Fermer"],
      displayName: "Nom",
      save: "Enregistrer",
      cancel: "Annuler",
      changePhoto: "Changer la photo",
      photoDesc: "Image carrée, max 10Mo",
      placeholder: "Entrez votre nom",
      sizeError: "Fichier trop lourd (Max 10Mo)",
      signIn: "Se connecter",
      signOut: "Se déconnecter",
      guestLabel: "Sign in",
      quotaLabel: "Restant aujourd'hui",
    }
  };


  const t = i18n[language];
  const [accountLabel, editLabel, languageLabel, themeLabel, darkLabel, lightLabel, closeLabel] = t.accountLabels;
  const name = signedOut ? t.guestLabel : userProfile.name;

  function closeAccount() {
    const element = dialog.current;
    if (!element) return;
    if (element.matches(':popover-open')) element.hidePopover();
    else element.close();
    trigger.current?.focus();
  }

  function closeLanguages() {
    if (languageList.current?.matches(':popover-open')) languageList.current.hidePopover();
    languageButton.current?.focus();
  }

  /** 언어 목록은 메뉴 위에 뜬다 — 메뉴 안에서 펼치면 메뉴가 늘어나 테마·로그인이 밀렸다. 아래 자리가 모자라면 위로 */
  function placeLanguages(list: HTMLDivElement) {
    const bounds = languageButton.current?.getBoundingClientRect();
    if (!bounds) return;
    const height = Object.keys(languages).length * 38 + 10;
    const below = bounds.bottom + 4 + height <= window.innerHeight - 8;
    list.style.right = `${window.innerWidth - bounds.right}px`;
    list.style.top = below ? `${bounds.bottom + 4}px` : 'auto';
    list.style.bottom = below ? 'auto' : `${window.innerHeight - bounds.top + 4}px`;
  }

  function openAccount() {
    setDraft(null);
    setIsDarkMode(document.documentElement.classList.contains('dark'));
    const element = dialog.current;
    if (!element) return;
    element.style.removeProperty('left');
    element.style.removeProperty('bottom');
    element.style.removeProperty('width');
    element.style.removeProperty('top');
    element.style.removeProperty('border-radius');
    element.style.removeProperty('margin');
    element.style.removeProperty('transform');
    if (mobileTrigger) {
      element.style.left = '50%';
      element.style.top = '50%';
      element.style.bottom = 'auto';
      element.style.width = `${Math.min(304, window.innerWidth - 32)}px`;
      element.style.borderRadius = '20px';
      element.style.transform = 'translate(-50%, -50%)';
      element.showModal();
      return;
    }
    if (window.innerWidth >= 768 && trigger.current) {
      const bounds = trigger.current.getBoundingClientRect();
      element.style.left = `${compact ? bounds.right + 12 : bounds.left}px`;
      element.style.bottom = `${window.innerHeight - bounds.top + 8}px`;
      element.style.width = `${compact ? 248 : bounds.width}px`;
      element.showPopover();
      element.querySelector<HTMLButtonElement>('button')?.focus();
      return;
    }
    element.showModal();
  }

  function toggleTheme() {
    const dark = document.documentElement.classList.toggle('dark');
    setIsDarkMode(dark);
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* 저장소가 차단돼도 전환은 유지한다. */ }
  }

  function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast(t.sizeError, 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const avatarUrl = reader.result;
      if (typeof avatarUrl === 'string') setDraft(current => current && { ...current, avatarUrl });
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className={mobileTrigger ? 'md:hidden' : 'mx-3 hidden shrink-0 border-t border-indigo-200/50 py-3 dark:border-white/10 md:block'}>
      <button ref={trigger} type="button" aria-haspopup="dialog" aria-label={accountLabel} title={accountLabel}
        onClick={openAccount} className={mobileTrigger ? 'flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10' : compact ? `${rowBase} justify-center` : row}>
        <Avatar src={userProfile.avatarUrl} name={userProfile.name} className="h-9 w-9 shrink-0 rounded-full bg-indigo-100 text-sm dark:bg-indigo-900" />
        {!compact && !mobileTrigger && <><span className="min-w-0 flex-1 truncate">{name}</span><i className="fa-solid fa-ellipsis" aria-hidden="true" /></>}
      </button>
      <dialog ref={dialog} popover="auto" aria-labelledby={titleId}
        onKeyDown={event => {
          if (event.key === 'Escape' && dialog.current?.matches(':popover-open')) {
            event.preventDefault();
            closeAccount();
          }
        }}
        onClick={event => { if (event.target === event.currentTarget) closeAccount(); }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-indigo-200/90 bg-white/95 p-0 text-slate-800 shadow-[0_18px_48px_rgba(49,46,129,0.2)] backdrop-blur-2xl backdrop:bg-slate-950/45 dark:border-transparent dark:bg-[#232d52]/95 dark:text-slate-100 dark:shadow-[0_20px_56px_rgba(2,6,23,0.72)] md:right-auto md:rounded-xl md:text-[13px] md:backdrop:bg-transparent z-[80]">
        <div className="space-y-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:space-y-1 md:p-2">
          <div className="flex items-center gap-3 border-b border-indigo-200/50 pb-3 dark:border-indigo-200/10">
            <Avatar src={userProfile.avatarUrl} name={userProfile.name} className="h-10 w-10 shrink-0 rounded-full text-base" />
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-sm font-semibold">{draft ? editLabel : name}</h2>
              {!signedOut && userEmail && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{userEmail}</p>}
            </div>
            <button type="button" aria-label={closeLabel} onClick={closeAccount} className="h-9 w-9 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </div>
          {draft ? (
            <form className="space-y-3 pt-2" onSubmit={event => {
              event.preventDefault();
              onUpdateProfile(draft);
              setDraft(null);
            }}>
              <div className="flex items-center gap-3">
                <Avatar src={draft.avatarUrl} name={draft.name || name} className="h-12 w-12 rounded-full text-lg" />
                <div>
                  <button type="button" onClick={() => fileInput.current?.click()} className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">{t.changePhoto}</button>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.photoDesc}</p>
                  <input ref={fileInput} type="file" accept="image/*" onChange={onPhotoChange} hidden />
                </div>
              </div>
              <label className="block space-y-1 text-sm">
                <span>{t.displayName}</span>
                <input value={draft.name} placeholder={t.placeholder} onChange={event => setDraft({ ...draft, name: event.target.value })}
                  className="block w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 dark:border-white/15" />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" className="rounded-lg px-3 py-2 text-sm" onClick={() => setDraft(null)}>{t.cancel}</button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white">{t.save}</button>
              </div>
            </form>
          ) : (
            <div>
              {!signedOut && (
                <button type="button" className={row} onClick={() => setDraft(userProfile)}>
                  <i className="fa-solid fa-user-pen w-4" aria-hidden="true" />{editLabel}
                </button>
              )}
              {quotaLeft && (quotaLeft.gpt !== undefined || quotaLeft.gemini !== undefined) && (
                // 제목과 값을 한 줄에 두면 좁은 메뉴(접힌 사이드바 248px·프랑스어)에서 제목이 여러 줄로 접힌다 → 값은 아랫줄 칩
                <div className={`${row} cursor-default items-start hover:bg-transparent dark:hover:bg-transparent`}>
                  <i className="fa-solid fa-gauge-high mt-0.5 w-4" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <span className="block whitespace-nowrap">{t.quotaLabel}</span>
                    {/* 두 칩 폭을 같게 — 1fr 열은 더 넓은 쪽에 맞춰진다 */}
                    <span className={`mt-1.5 inline-grid gap-1.5 ${quotaLeft.gemini !== undefined && quotaLeft.gpt !== undefined ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      {quotaLeft.gemini !== undefined && (
                        <span className="inline-flex items-center justify-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-inset ring-sky-300/70 dark:bg-sky-400/15 dark:text-sky-200 dark:ring-sky-300/30">
                          Gemini <span className="tabular-nums">{quotaLeft.gemini}</span>
                        </span>
                      )}
                      {quotaLeft.gpt !== undefined && (
                        <span className="inline-flex items-center justify-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800 ring-1 ring-inset ring-violet-300/70 dark:bg-violet-400/15 dark:text-violet-200 dark:ring-violet-300/30">
                          GPT <span className="tabular-nums">{quotaLeft.gpt}</span>
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              )}
              <button ref={languageButton} type="button" className={row} aria-expanded={languageOpen} popoverTarget={languagesId}>
                <i className="fa-solid fa-globe w-4" aria-hidden="true" />
                <span className="flex-1">{languageLabel}</span>
                <span className="text-slate-600 dark:text-slate-300">{languages[language]}</span>
                <i className={`fa-solid fa-chevron-down text-[10px] transition-transform ${languageOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              <div ref={languageList} id={languagesId} popover="auto" role="group" aria-label={languageLabel}
                onBeforeToggle={event => { if (event.newState === 'open') placeLanguages(event.currentTarget); }}
                onToggle={event => {
                  const open = event.newState === 'open';
                  setLanguageOpen(open);
                  if (open) event.currentTarget.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
                }}
                className="fixed inset-auto m-0 w-44 rounded-xl border border-indigo-200/80 bg-white p-1 text-slate-800 shadow-[0_12px_32px_rgba(49,46,129,0.22)] dark:border-transparent dark:bg-[#2f3b6e] dark:shadow-[0_14px_36px_rgba(2,6,23,0.7)]"
                onKeyDown={event => {
                  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
                  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    closeLanguages();
                  }
                }}>
                {(Object.keys(languages) as Language[]).map(code => (
                  <button key={code} type="button" aria-pressed={language === code}
                    onClick={() => { onLanguageChange(code); closeLanguages(); }}
                    className={`flex h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-[13px] transition-colors ${language === code
                      ? 'bg-indigo-50 font-semibold text-indigo-800 dark:bg-indigo-400/15 dark:text-violet-200'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'}`}>
                    <span>{languages[code]}</span>
                    {language === code && <i className="fa-solid fa-check text-[10px]" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              <button type="button" className={row} onClick={toggleTheme}>
                <i className={`fa-solid w-4 ${isDarkMode ? 'fa-moon' : 'fa-sun'}`} aria-hidden="true" />
                <span className="flex-1">{themeLabel}</span><span className="text-slate-600 dark:text-indigo-200/80">{isDarkMode ? darkLabel : lightLabel}</span>
              </button>
              <div className="mt-2 border-t border-indigo-200/50 pt-2 dark:border-indigo-200/10">
                <button type="button" className={row} onClick={() => { closeAccount(); if (signedOut) onLogin(); else onSignOut(); }}>
                  <i className={`fa-solid w-4 ${signedOut ? 'fa-right-to-bracket' : 'fa-arrow-right-from-bracket'}`} aria-hidden="true" />
                  {signedOut ? t.signIn : t.signOut}
                </button>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
