/**
 * 보조 라우트(링크 읽기·약 사진·상영 정보) 하루 한도 초과 안내 — 서버 429(server/aux-quota.ts).
 * 채팅 한도 안내와 같은 말투, 다시 채워지는 시각은 KST 0시(사용량이 KST 날짜로 나뉜다).
 */
type AuxKind = 'fetch_url' | 'drug_image' | 'showtimes';
type Lang = 'ko' | 'en' | 'es' | 'fr';

const MESSAGES: Record<AuxKind, Record<Lang, string>> = {
    fetch_url: {
        ko: '오늘 링크 읽기 한도를 다 썼어요 · 자정에 다시 채워져요',
        en: "Today's link-reading limit reached · Resets at midnight KST",
        es: 'Límite de lectura de enlaces de hoy alcanzado · Se renueva a medianoche (KST)',
        fr: 'Limite de lecture de liens du jour atteinte · Renouvelée à minuit (KST)',
    },
    drug_image: {
        ko: '오늘 약 사진 불러오기 한도를 다 썼어요 · 자정에 다시 채워져요',
        en: "Today's pill photo limit reached · Resets at midnight KST",
        es: 'Límite de fotos de medicamentos de hoy alcanzado · Se renueva a medianoche (KST)',
        fr: 'Limite de photos de médicaments du jour atteinte · Renouvelée à minuit (KST)',
    },
    showtimes: {
        ko: '오늘 상영 정보 조회 한도를 다 썼어요 · 자정에 다시 채워져요',
        en: "Today's showtimes limit reached · Resets at midnight KST",
        es: 'Límite de horarios de hoy alcanzado · Se renueva a medianoche (KST)',
        fr: 'Limite des séances du jour atteinte · Renouvelée à minuit (KST)',
    },
};

export const auxQuotaMessage = (kind: AuxKind, language?: string): string =>
    MESSAGES[kind][(['ko', 'en', 'es', 'fr'].includes(language as string) ? language : 'ko') as Lang];

// 약 카드 여러 장이 한꺼번에 막히면 같은 토스트가 겹친다 — 종류마다 페이지당 한 번
const shown = new Set<AuxKind>();

/** 토스트로 한 번 알린다(App 의 custom-toast 수신). */
export const notifyAuxQuota = (kind: AuxKind, language?: string): void => {
    if (shown.has(kind) || typeof window === 'undefined') return;
    shown.add(kind);
    window.dispatchEvent(new CustomEvent('custom-toast', { detail: { message: auxQuotaMessage(kind, language), type: 'info' } }));
};
