import React, { useState } from 'react';
import PlaceMap, { usePagePlaces, PinBadge } from './PlaceMap';

interface PharmacyHours {
  mon: string; tue: string; wed: string; thu: string;
  fri: string; sat: string; sun: string; holiday: string;
}

interface Pharmacy {
  name: string;
  address: string;
  phone: string;
  lat: number;
  lon: number;
  hours_today: string;
  is_open_now: boolean;
  hours?: PharmacyHours;
}

interface PharmacyData {
  query: string;
  pharmacies: Pharmacy[];
  summary?: string;
  notice?: string;
  /** 약국 API 장애로 카카오 로컬 검색에서 온 목록 — 영업시간이 없어 영업중/종료를 표시하지 않는다(PLAN_PLACE_FALLBACK_261213) */
  source?: 'kakao';
}

type Lang = 'ko' | 'en' | 'es' | 'fr';

interface PharmacyRendererProps {
  data: PharmacyData;
  language?: Lang;
}

const PAGE_SIZE = 5;

/**
 * API 계약값 — 공공데이터포털 약국 API 가 hours_today 로 주는 휴무 표시. **번역 금지.**
 * checkIsOpen 과 주간표의 휴무 판정에 쓰인다. 언어별로 바꾸면 영업중 판정이 깨진다.
 */
const API_CLOSED_DAY = '휴무';

/**
 * 요일은 키와 라벨을 분리한다(key: 'mon' / label: '월') — 키는 데이터, 라벨만 언어별.
 * 다른 렌더러 i18n 도 같은 패턴을 따른다.
 */
const DAY_LABELS = [
  { key: 'mon', color: undefined },
  { key: 'tue', color: undefined },
  { key: 'wed', color: undefined },
  { key: 'thu', color: undefined },
  { key: 'fri', color: undefined },
  { key: 'sat', color: 'text-blue-400' },
  { key: 'sun', color: 'text-red-400' },
  { key: 'holiday', color: 'text-amber-400' },
] as const;

const DAY_LABEL: Record<Lang, Record<string, string>> = {
  ko: { mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일', holiday: '공휴' },
  en: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun', holiday: 'Hol' },
  es: { mon: 'Lun', tue: 'Mar', wed: 'Mié', thu: 'Jue', fri: 'Vie', sat: 'Sáb', sun: 'Dom', holiday: 'Fest' },
  fr: { mon: 'Lun', tue: 'Mar', wed: 'Mer', thu: 'Jeu', fri: 'Ven', sat: 'Sam', sun: 'Dim', holiday: 'Fér' },
};

const T: Record<Lang, Record<string, string>> = {
  ko: { notFound: '약국 정보를 찾을 수 없습니다.', search: '약국 검색', totalOf: '총 {n}개 중 영업중', openCount: '{n}개', open: '영업중', closed: '종료', dayOff: '휴무', hoursTitle: '주간 · 공휴일 운영시간', prev: '이전', next: '다음', mapTitle: '카카오지도에서 보기', phone: '전화번호', totalKakao: '총 {n}개 · 카카오 지도 검색' },
  en: { notFound: 'No pharmacies found.', search: 'pharmacy search', totalOf: '{n} found · open now', openCount: '{n}', open: 'Open', closed: 'Closed', dayOff: 'Closed', hoursTitle: 'Weekly · holiday hours', prev: 'Prev', next: 'Next', mapTitle: 'View on Kakao Map', phone: 'Phone', totalKakao: '{n} found · Kakao Map search' },
  es: { notFound: 'No se encontraron farmacias.', search: 'búsqueda de farmacias', totalOf: '{n} encontradas · abiertas ahora', openCount: '{n}', open: 'Abierta', closed: 'Cerrada', dayOff: 'Cerrado', hoursTitle: 'Horario semanal · festivos', prev: 'Anterior', next: 'Siguiente', mapTitle: 'Ver en Kakao Map', phone: 'Teléfono', totalKakao: '{n} encontradas · búsqueda en Kakao Map' },
  fr: { notFound: 'Aucune pharmacie trouvée.', search: 'recherche de pharmacies', totalOf: '{n} trouvées · ouvertes', openCount: '{n}', open: 'Ouverte', closed: 'Fermée', dayOff: 'Fermé', hoursTitle: 'Horaires hebdo · jours fériés', prev: 'Précédent', next: 'Suivant', mapTitle: 'Voir sur Kakao Map', phone: 'Téléphone', totalKakao: '{n} trouvées · recherche Kakao Map' },
};

const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

// 현재 KST 요일 키
const getTodayKey = (): string => {
  const d = new Date(new Date().toLocaleString('en', { timeZone: 'Asia/Seoul' }));
  return ['sun','mon','tue','wed','thu','fri','sat'][d.getDay()];
};

/**
 * hours_today 문자열(예: "09:00~18:00")로 실시간 is_open_now 를 계산한다.
 * hours_today 가 없으면 도구가 미리 계산한 값으로 폴백.
 */
const checkIsOpen = (hoursToday: string | undefined, fallback: boolean): boolean => {
  if (!hoursToday || hoursToday === API_CLOSED_DAY) return false;
  const [startStr, endStr] = hoursToday.split('~');
  if (!startStr || !endStr) return fallback;
  const now = new Date(new Date().toLocaleString('en', { timeZone: 'Asia/Seoul' }));
  const cur = now.getHours() * 100 + now.getMinutes();
  const start = parseInt(startStr.replace(':', ''));
  const end   = parseInt(endStr.replace(':', ''));
  return cur >= start && cur <= end;
};

// 지도 핀 — 참조가 렌더마다 바뀌면 지도가 범위를 다시 맞추므로 모듈 상수로 둔다
const PIN_COLOR = '#10b981';
const EMPTY_PHARMACIES: Pharmacy[] = [];
const pinTitle = (x: Pharmacy) => x.name;

export const PharmacyRenderer: React.FC<PharmacyRendererProps> = ({ data, language = 'ko' }) => {
  const lang: Lang = (['ko', 'en', 'es', 'fr'].includes(language as string) ? language : 'ko') as Lang;
  const tt = T[lang];
  const [page, setPage] = useState(0);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const todayKey = getTodayKey();
  const pin = usePagePlaces(data?.pharmacies ?? EMPTY_PHARMACIES, page, PAGE_SIZE, PIN_COLOR, pinTitle);

  if (!data?.pharmacies?.length) {
    return (
      <div className="my-4 p-6 rounded-3xl bg-white/5 border border-white/10 text-center text-slate-400">
        <i className="fa-solid fa-store-slash text-2xl mb-2 block" />
        <p className="text-sm">{data?.notice || tt.notFound}</p>
      </div>
    );
  }

  const totalPages = Math.ceil(data.pharmacies.length / PAGE_SIZE);
  const pageItems = data.pharmacies.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const openCount = data.pharmacies.filter(p => p.is_open_now).length;
  const viaKakao = data.source === 'kakao';

  const kakaoMapUrl = (lat: number, lon: number, name: string) =>
    `https://map.kakao.com/link/map/${encodeURIComponent(name)},${lat},${lon}`;

  const toggleExpand = (i: number) =>
    setExpandedIdx(prev => prev === i ? null : i);

  const handlePhoneClick = (e: React.MouseEvent<HTMLAnchorElement>, phone: string) => {
    e.stopPropagation();
    // 모바일 기기인지 판별
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isMobile) {
      // PC에서는 tel: 링크 이동 차단 후 번호 복사 및 알림
      e.preventDefault();
      navigator.clipboard.writeText(phone).catch(() => {});
      window.dispatchEvent(new CustomEvent('custom-toast', {
        detail: { message: `📞 ${tt.phone}: ${phone}`, type: 'success' }
      }));
    }
  };

  return (
    <div className="my-4 w-full">
      {/* 헤더 */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <i className="fa-solid fa-prescription-bottle-medical text-white text-xs" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {data.query} {tt.search}
            </h3>
            <p className="text-[11px] text-slate-400">
              {viaKakao ? fill(tt.totalKakao, { n: data.pharmacies.length }) : <>
                {fill(tt.totalOf, { n: data.pharmacies.length })}
                <span className="ml-1 font-bold text-emerald-500">{fill(tt.openCount, { n: openCount })}</span>
              </>}
            </p>
          </div>
        </div>
      </div>
      {data.notice && (
        <p className="-mt-2 mb-3 text-[11px] text-slate-400">{data.notice}</p>
      )}

      {data.summary && (
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 px-1">{data.summary}</p>
      )}

      {/* 카드 — w-full 로 내용 길이와 무관하게 폭 고정 */}
      <PlaceMap places={pin.places} activeKey={pin.activeKey} onSelect={pin.select} panTarget={pin.panTarget} ariaLabel={`${data.query} ${tt.search}`} />
      <div ref={pin.listRef} className="flex flex-col gap-2 w-full">
        {pageItems.map((p, i) => {
          const isExpanded = expandedIdx === i;
          const hasHours = !!p.hours;
          // is_open 은 항상 렌더 시점에 hours_today 로 계산 (실시간 정확)
          const isOpen = checkIsOpen(p.hours_today, p.is_open_now);

          return (
            <div
              key={`${p.name}-${i}`}
              className={`group relative w-full rounded-2xl border border-white/10 dark:border-white/[0.06] bg-white/60 dark:bg-white/[0.04] backdrop-blur-xl overflow-hidden transition-all duration-200 hover:border-emerald-400/30 ${pin.isActive(i) ? 'ring-2 ring-indigo-400/70' : ''}`}
              data-place-key={pin.keyFor(i)}
              onMouseEnter={() => pin.hover(i)}
              onClick={() => pin.focus(i)}
            >
              {/* 영업/종료 띠 */}
              <div className={`absolute left-0 top-0 bottom-0 w-1 rounded-l-2xl ${isOpen ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`} />

              {/* 메인 행 — 고정 높이 */}
              <div
                className={`pl-4 pr-3 sm:pl-5 sm:pr-4 h-[72px] sm:h-[84px] flex items-center ${hasHours ? 'cursor-pointer' : ''}`}
                onClick={() => hasHours && toggleExpand(i)}
              >
                <div className="flex items-center justify-between gap-2 w-full min-w-0">
                  {/* 왼쪽 */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <PinBadge label={pin.labelFor(i)} color={PIN_COLOR} />
                      <span className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white truncate max-w-[140px] sm:max-w-[300px] lg:max-w-[520px] xl:max-w-[680px]">{p.name}</span>
                      {!viaKakao && <span className={`shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full ${
                        isOpen
                          ? 'bg-emerald-500/10 border border-emerald-500/20'
                          : 'bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10'
                      }`}>
                        <span className={`w-1 h-1 rounded-full shrink-0 ${isOpen ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                        <span className={`text-[8px] font-bold leading-none ${isOpen ? 'text-emerald-500' : 'text-slate-400'}`}>
                          {isOpen ? tt.open : tt.closed}
                        </span>
                      </span>}
                    </div>
                    <p className="text-[11px] sm:text-[12px] text-slate-500 dark:text-slate-400 truncate leading-snug w-full">
                      {p.address.replace(/^서울특별시 /, '')}
                    </p>
                    {p.hours_today && (
                      <div className="mt-0.5 flex items-center gap-1">
                        <i className="fa-regular fa-clock text-[9px] sm:text-[10px] text-slate-400" />
                        <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-medium tabular-nums">{p.hours_today}</span>
                      </div>
                    )}
                  </div>

                  {/* 오른쪽: 버튼 + 펼치기 화살표 */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex flex-col gap-1">
                      {p.phone && (
                        <a
                          href={`tel:${p.phone}`}
                          onClick={e => handlePhoneClick(e, p.phone)}
                          className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-emerald-500/10 hover:text-emerald-500 text-slate-500 dark:text-slate-400 transition-colors"
                          title={p.phone}
                        >
                          <i className="fa-solid fa-phone text-[10px]" />
                        </a>
                      )}
                      {p.lat && p.lon && (
                        <a
                          href={kakaoMapUrl(p.lat, p.lon, p.name)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()}
                          className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-yellow-400/10 hover:text-yellow-500 text-slate-500 dark:text-slate-400 transition-colors"
                          title={tt.mapTitle}
                        >
                          <i className="fa-solid fa-location-dot text-[10px]" />
                        </a>
                      )}
                    </div>
                    {hasHours && (
                      <i className={`fa-solid fa-chevron-down text-[10px] text-slate-400 transition-transform duration-200 ml-1 ${isExpanded ? 'rotate-180' : ''}`} />
                    )}
                  </div>
                </div>
              </div>

              {/* 아코디언: 요일 표 */}
              {hasHours && isExpanded && (
                <div className="px-2 sm:px-5 pb-4 pt-1 border-t border-white/5 dark:border-white/[0.04]">
                  <p className="text-[9px] font-black text-slate-400/50 uppercase tracking-widest mb-2 px-2 sm:px-0">{tt.hoursTitle}</p>
                  <div className="grid grid-cols-8 gap-0.5 sm:gap-1 text-center">
                    {DAY_LABELS.map(({ key, color }) => {
                      const val = p.hours![key as keyof PharmacyHours];
                      const isToday = key === todayKey;
                      const isOff = val === API_CLOSED_DAY || !val;
                      const [start, end] = val && val !== API_CLOSED_DAY ? val.split('~') : ['', ''];
                      return (
                        <div key={key} className="space-y-1">
                          <span className={`text-[8.5px] font-bold whitespace-nowrap tracking-tighter ${isToday ? 'text-emerald-400' : color || 'text-slate-500'}`}>
                            {DAY_LABEL[lang][key]}{isToday ? ' ●' : ''}
                          </span>
                          <div className={`rounded-md sm:rounded-lg py-1 px-0 flex flex-col items-center justify-center min-h-[32px] ${
                            isToday
                              ? 'bg-emerald-500/15 border border-emerald-500/30'
                              : isOff
                                ? 'bg-red-500/5 border border-red-500/10'
                                : 'bg-white/[0.03] border border-white/[0.06]'
                          }`}>
                            {isOff ? (
                              <p className="text-[7.5px] sm:text-[8px] font-bold text-slate-600 tracking-tighter">{tt.dayOff}</p>
                            ) : (
                              <>
                                <p className={`text-[7.5px] sm:text-[8.5px] font-black tracking-tighter leading-none whitespace-nowrap ${isToday ? 'text-emerald-300' : 'text-slate-300'}`}>{start}</p>
                                <p className={`text-[7.5px] sm:text-[8px] tracking-tighter leading-none mt-0.5 whitespace-nowrap ${isToday ? 'text-emerald-400/60' : 'text-slate-600'}`}>~{end}</p>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 페이지네이션 */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            onClick={() => setPage(p => Math.max(0, p - 1))}
            disabled={page === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 disabled:opacity-30 hover:enabled:bg-emerald-500/10 hover:enabled:text-emerald-500 hover:enabled:border-emerald-400/30 transition-all"
          >
            <i className="fa-solid fa-chevron-left text-[10px]" />
            {tt.prev}
          </button>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => (
              <button
                key={i}
                onClick={() => setPage(i)}
                className={`w-7 h-7 rounded-lg text-[11px] font-bold transition-all ${
                  i === page
                    ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30'
                    : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <button
            onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
            disabled={page === totalPages - 1}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 disabled:opacity-30 hover:enabled:bg-emerald-500/10 hover:enabled:text-emerald-500 hover:enabled:border-emerald-400/30 transition-all"
          >
            {tt.next}
            <i className="fa-solid fa-chevron-right text-[10px]" />
          </button>
        </div>
      )}
    </div>
  );
};
