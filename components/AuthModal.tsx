import React, { useEffect, useState } from 'react';
import { Language } from '../types';
import GoogleIdButton from './GoogleIdButton';
import { GOOGLE_CLIENT_ID, type GoogleCredential } from '../src/lib/google-id';
import { reportClientError } from '../src/lib/client-error';

/**
 * 로그인 창 — 회원 전용(PLAN_MEMBERS_ONLY_261222). 게스트 ↔ Google 연결·충돌 화면은 없앴다(게스트가 없다).
 * Google 은 GIS ID 토큰(앱 안에서 끝남, 동의 화면에 앱 도메인), 카카오는 리다이렉트.
 */
interface AuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    /** 왜 열렸는가 — 'send' 보내기·첨부를 눌러서, 'login' 계정 메뉴·대화 주소에서 */
    reason?: 'send' | 'login';
    /** GIS 를 못 쓸 때(클라이언트 ID 없음·스크립트 차단) 리다이렉트 Google 로그인 */
    onGoogleRedirect: () => Promise<void>;
    /** GIS ID 토큰으로 로그인 — 성공하면 훅이 새로고침한다 */
    onCredential: (cred: GoogleCredential) => Promise<void>;
    onKakao: () => Promise<void>;
    isDark: boolean;
    language: Language;
}

const i18n = {
    ko: {
        sendTitle: '로그인하고 계속하기',
        loginTitle: 'AXVI Agent 시작하기',
        subtitle: 'Google 또는 카카오 계정으로 로그인하세요.',
        google: 'Google로 계속하기',
        kakao: '카카오 로그인',
        busy: '로그인하는 중',
        genericError: '로그인하지 못했습니다. 잠시 후 다시 시도해주세요.',
        close: '닫기',
    },
    en: {
        sendTitle: 'Sign in to continue',
        loginTitle: 'Get started with AXVI Agent',
        subtitle: 'Sign in with your Google or Kakao account.',
        google: 'Continue with Google',
        kakao: 'Login with Kakao',
        busy: 'Signing in',
        genericError: 'Could not sign in. Please try again.',
        close: 'Close',
    },
    es: {
        sendTitle: 'Inicia sesión para continuar',
        loginTitle: 'Empieza con AXVI Agent',
        subtitle: 'Inicia sesión con tu cuenta de Google o Kakao.',
        google: 'Continuar con Google',
        kakao: 'Login with Kakao',
        busy: 'Iniciando sesión',
        genericError: 'No se pudo iniciar sesión. Inténtalo de nuevo.',
        close: 'Cerrar',
    },
    fr: {
        sendTitle: 'Connectez-vous pour continuer',
        loginTitle: 'Commencer avec AXVI Agent',
        subtitle: 'Connectez-vous avec votre compte Google ou Kakao.',
        google: 'Continuer avec Google',
        kakao: 'Login with Kakao',
        busy: 'Connexion',
        genericError: 'Échec de la connexion. Veuillez réessayer.',
        close: 'Fermer',
    },
};

/** brands 아이콘셋이 로드되지 않아 fa-google을 못 쓴다 → 공식 G 마크 인라인. */
const GoogleMark = () => (
    <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.02-3.7H.96v2.34A9 9 0 0 0 9 18z" />
        <path fill="#FBBC05" d="M3.98 10.72a5.4 5.4 0 0 1 0-3.44V4.94H.96a9 9 0 0 0 0 8.12l3.02-2.34z" />
        <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A9 9 0 0 0 .96 4.94l3.02 2.34C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
);

/** 카카오 심볼(말풍선) — 공식 리소스 형태, 검정 90%. */
const KakaoMark = () => (
    <svg viewBox="0 0 18 18" className="w-[18px] h-[18px] shrink-0" aria-hidden="true">
        <path fill="rgba(0,0,0,0.9)" d="M9 1.5C4.58 1.5 1 4.33 1 7.82c0 2.25 1.5 4.22 3.75 5.34l-.96 3.5c-.08.3.26.54.52.37l4.13-2.74c.18.02.37.03.56.03 4.42 0 8-2.83 8-6.32S13.42 1.5 9 1.5z" />
    </svg>
);

const AuthModal: React.FC<AuthModalProps> = ({
    isOpen, onClose, reason = 'login', onGoogleRedirect, onCredential, onKakao, isDark, language,
}) => {
    const t = i18n[language] || i18n.ko;
    // GIS 를 못 쓰면(클라이언트 ID 없음·스크립트 차단) 리다이렉트 버튼으로 떨어진다.
    const [gisFailed, setGisFailed] = useState(!GOOGLE_CLIENT_ID);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => { setBusy(false); setError(null); }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    /** 공통 — 실패 원본은 서버 로그로(client-error.ts), 화면엔 한 줄 */
    const run = (tag: 'auth.idToken' | 'auth.kakao' | 'auth.signIn', fn: () => Promise<void>) => async () => {
        setBusy(true); setError(null);
        try {
            await fn();
            // 성공하면 새로고침(GIS)·리다이렉트(카카오·Google 대체)로 페이지를 떠난다
        } catch (e: any) {
            reportClientError(tag, e);
            setError(t.genericError);
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
            <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-md modal-backdrop-in" onClick={onClose} />

            <div className="relative w-full max-w-sm modal-panel-in">
                <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.3)] border border-slate-200 dark:border-white/10 overflow-hidden">
                    <button
                        onClick={onClose}
                        aria-label={t.close}
                        className="absolute right-3 top-3 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                    >
                        <i className="fa-solid fa-xmark text-sm" />
                    </button>

                    <div className="p-6">
                        <div className="flex justify-center pt-1 pb-4">
                            <img src="/icon-192.png" alt="" className="w-12 h-12 rounded-2xl ring-1 ring-slate-200 dark:ring-white/10" />
                        </div>
                        <div className="text-center space-y-1.5">
                            <h3 id="auth-modal-title" className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                                {reason === 'send' ? t.sendTitle : t.loginTitle}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">{t.subtitle}</p>
                        </div>

                        {!gisFailed ? (
                            <div className="mt-5">
                                <GoogleIdButton
                                    onCredential={cred => { void run('auth.idToken', () => onCredential(cred))(); }}
                                    onUnavailable={() => setGisFailed(true)}
                                    language={language}
                                    isDark={isDark}
                                    disabled={busy}
                                />
                            </div>
                        ) : (
                            <button
                                onClick={run('auth.signIn', onGoogleRedirect)}
                                disabled={busy}
                                className="w-full mt-5 h-[36px] rounded-full bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-60 text-slate-800 dark:text-slate-100 font-medium text-[15.75px] flex items-center justify-center gap-2.5 transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                            >
                                <GoogleMark />
                                {t.google}
                            </button>
                        )}

                        {/* 카카오 로그인 버튼 — 카카오 디자인 가이드: #FEE500 · 검정 심볼 · "카카오 로그인" 문구. 높이·글자 크기는 Google 버튼(GIS medium 14px 를 36px 높이로 키운 15.75px)에 맞춘다 */}
                        <button
                            onClick={run('auth.kakao', onKakao)}
                            disabled={busy}
                            className="w-full mt-2.5 h-[36px] rounded-full bg-[#FEE500] hover:brightness-95 disabled:opacity-60 text-[rgba(0,0,0,0.85)] font-medium text-[15.75px] flex items-center justify-center gap-2 transition-[filter] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                        >
                            <KakaoMark />
                            {t.kakao}
                        </button>

                        {/* 채팅의 상태 문구와 같은 빛 흐름 — 멈춘 글자는 로그인이 몇 초 걸리면 멈춘 것처럼 보인다 */}
                        {busy && <p role="status" className="mt-3 text-center text-xs"><span className="status-shimmer">{t.busy}</span></p>}
                        {error && <p className="mt-3 text-center text-xs font-medium text-red-500">{error}</p>}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AuthModal;
