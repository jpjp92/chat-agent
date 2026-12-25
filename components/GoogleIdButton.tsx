import React, { useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID, loadGoogleIdentity, makeRawNonce, sha256Hex, gisLocale, type GoogleCredential } from '../src/lib/google-id';

interface Props {
    /** ID 토큰을 받았을 때. nonce 는 **원문** — Supabase 에 그대로 넘긴다. */
    onCredential: (cred: GoogleCredential) => void;
    /** 클라이언트 ID 없음·스크립트 차단·초기화 실패 → 호출부가 리다이렉트 버튼을 보인다. */
    onUnavailable: () => void;
    language: string;
    isDark: boolean;
    disabled?: boolean;
}

// GIS 버튼 문구(text: 'continue_with')와 같은 말 — iframe 이 그려지기 전 자리표시자에 쓴다
const PLACEHOLDER_LABEL = { ko: 'Google 계정으로 계속하기', en: 'Continue with Google', es: 'Continuar con Google', fr: 'Continuer avec Google' } as const;

/**
 * `medium`(32px·글자 14px)을 카카오 버튼과 같은 36px·15.75px 로 키운다(40px 면 글자가 창 제목만큼 커진다). `large` 는 로그인한 적이 있으면 이름·이메일·사진이 든 두 줄 버튼으로 바뀌는데
 * (Google 이 정한 모양이라 비율을 못 고친다), `medium` 이하면 그 버튼이 나오지 않는다 → DEV_261225 §2
 */
const SCALE = 36 / 32;

/**
 * Google 공식 로그인 버튼(GIS renderButton). ID 토큰 흐름은 **Google 이 그린 버튼**으로만 시작된다 —
 * 우리 버튼에서 `prompt()`(One Tap)를 부르면 사용자가 한 번 닫은 뒤 쿨다운으로 조용히 안 뜬다.
 * nonce 는 렌더마다 새로 만든다(재사용하면 재전송 방어가 무의미).
 */
const GoogleIdButton: React.FC<Props> = ({ onCredential, onUnavailable, language, isDark, disabled }) => {
    const box = useRef<HTMLDivElement>(null);
    // 콜백은 최신 것을 쓰되, 버튼은 언어·테마가 바뀔 때만 다시 그린다.
    const cb = useRef({ onCredential, onUnavailable });
    cb.current = { onCredential, onUnavailable };
    // GIS 가 iframe 을 그리기 전까지 같은 크기의 알약 자리표시자 — 빈칸에서 버튼이 툭 튀어나오지 않게
    const [ready, setReady] = useState(false);

    useEffect(() => {
        if (!GOOGLE_CLIENT_ID) { cb.current.onUnavailable(); return; }
        let cancelled = false;
        (async () => {
            try {
                const gid = await loadGoogleIdentity();
                const raw = makeRawNonce();
                const hashed = await sha256Hex(raw);
                if (cancelled || !box.current) return;
                gid.initialize({
                    client_id: GOOGLE_CLIENT_ID,
                    nonce: hashed,
                    callback: (res: { credential?: string }) => {
                        if (res?.credential) cb.current.onCredential({ token: res.credential, nonce: raw });
                    },
                    ux_mode: 'popup',
                    use_fedcm_for_button: true,
                    auto_select: false,
                    itp_support: true,
                });
                box.current.replaceChildren();
                gid.renderButton(box.current, {
                    type: 'standard',
                    // 다크에서도 흰 단색(outline) — filled_black 은 반투명 회색이라 카카오 노랑 옆에서 흐려 보인다.
                    theme: 'outline',
                    size: 'medium',
                    shape: 'pill',
                    text: 'continue_with',
                    logo_alignment: 'center',
                    locale: gisLocale(language),
                    width: Math.min(box.current.clientWidth || 320, 400),
                });
                // renderButton 은 iframe 을 넣고 바로 돌아온다 — iframe 이 그려질 짧은 틈을 자리표시자가 덮는다
                const frame = box.current.querySelector('iframe');
                if (frame) frame.addEventListener('load', () => { if (!cancelled) setReady(true); }, { once: true });
                setTimeout(() => { if (!cancelled) setReady(true); }, 1500);
            } catch (e) {
                console.error('[GoogleIdButton] GIS unavailable — falling back to redirect OAuth', e);
                if (!cancelled) cb.current.onUnavailable();
            }
        })();
        return () => { cancelled = true; };
    }, [language, isDark]);

    return (
        <div className="relative w-full h-[40px]">
            {!ready && (
                // 빈 알약이면 버튼이 아닌 것처럼 보였다 — GIS 버튼과 같은 로고·문구를 먼저 보인다(누를 수 없으니 흐리게)
                <div aria-hidden className="absolute inset-x-0 top-0 mx-auto h-9 max-w-[400px] rounded-full bg-white border border-slate-200 dark:border-white/10 flex items-center justify-center gap-2.5 text-[15.75px] font-medium text-[#3c4043]">
                    <svg viewBox="0 0 48 48" className="w-[18px] h-[18px] opacity-60">
                        <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/>
                        <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/>
                        <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/>
                        <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>
                    </svg>
                    <span className="opacity-60">{PLACEHOLDER_LABEL[language as keyof typeof PLACEHOLDER_LABEL] ?? PLACEHOLDER_LABEL.en}</span>
                </div>
            )}
            {/* color-scheme 을 라이트로 고정 — 페이지가 다크(color-scheme: dark)면 GIS iframe 문서(라이트)와 어긋나
                브라우저가 iframe 바탕을 불투명 흰색으로 칠해 알약 버튼 둘레에 흰 사각형이 생겼다(12-22).
                높이 고정(36px) + 알약 모양으로 자르기 — GIS 는 임시 버튼을 진짜 iframe 으로 바꿔 끼운다. 그 틈에 iframe 이 네모로
                칠해지거나 버튼이 둘로 쌓여 카카오 버튼을 밀었다(12-25). 바깥 2px 는 키보드 포커스 테두리 자리 */}
            <div
                className={`[color-scheme:light] [clip-path:inset(-2px_round_20px)] relative w-full max-w-[400px] mx-auto h-9 transition-opacity duration-200 ${!ready ? 'opacity-0' : disabled ? 'opacity-60' : 'opacity-100'} ${disabled ? 'pointer-events-none' : ''}`}
                aria-busy={disabled}
            >
                <div ref={box} className="absolute left-0 top-0 origin-top-left flex flex-col items-center" style={{ width: `${100 / SCALE}%`, transform: `scale(${SCALE})` }} />
            </div>
        </div>
    );
};

export default GoogleIdButton;
