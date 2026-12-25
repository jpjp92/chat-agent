'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHAINS, flatBranches, branchUrl, type ChainKey, type Branch } from '../lib/theaters';
import { theaterCoords } from '../lib/theater-coords';
import PlaceMap from './PlaceMap';
import type { MapPlace } from '../lib/geo/places';
import { setChainShowtimes } from '../lib/movie-context';
import { authedFetch } from '../services/geminiService';
import { reportClientError } from '../src/lib/client-error';
import { auxQuotaMessage } from '../src/lib/aux-quota-notice';

/**
 * 영화 상영시간표 카드 — CGV·롯데시네마·메가박스.
 * movieTool이 준 지역/기본지점(json:movie)을 받아, 체인별로 /api/showtimes를 호출(마운트·지점변경 시)해
 * 스켈레톤 → 카드(칩)로 렌더. 채팅 폭에 맞춘 변형(칩 1열·패널 경량화·영화 더보기) 적용.
 * 스파이크: scripts/movie/test-showtimes-server.mjs (DEV_260608 §9 ~ DEV_260611).
 */

interface Showtime { start: string; end: string; screen: string; screenFull?: string; left: number; total: number }
interface MovieEntry { chain: string; cinema: string; movie: string; date: string; poster: string; rating: string; format: string; showtimes: Showtime[] }
interface Payload { cinema?: string; movies?: number; total?: number; date?: string; list?: MovieEntry[]; ms?: number; cached?: boolean | string; age?: number; error?: string; reason?: string }
interface MovieData { region?: string; defaults?: Partial<Record<ChainKey, Branch>> }

const MOVIE_CAP = 3;   // 체인당 최초 노출 영화 수 (나머지는 더보기)

type Lang = 'ko' | 'en' | 'es' | 'fr';

/**
 * 번역 대상은 **UI 라벨과 상태 문구**뿐이다. 극장 체인명·지점명·영화 제목은
 * 고유명사라 원문을 유지한다 — 한국에 있는 비한국어 사용자가 현장 간판을 찾고
 * 지도 앱에 입력하는 데 쓰는 값이다(PLAN_LANG_COVERAGE_260805 §조치 A).
 *
 * `{region}`·`{chain}`·`{n}` 은 자리표시자다. 조사("…에는")를 문자열에 박으면
 * 다른 언어에서 어순이 깨지므로 **문장 단위로 키를 잡는다.**
 */
const T: Record<Lang, Record<string, string>> = {
  ko: {
    pickBranch: '지점 선택', collapse: '접기', moreChips: '더보기 +{n}', moreMovies: '영화 {n}개 더보기',
    fetchFail: '조회 실패', quota: auxQuotaMessage('showtimes', 'ko'), loading: '{branch} 조회 중', noShowtimes: '상영 회차 없음 (오늘/내일 모두)', noSearch: '검색 결과 없음', tomorrow: '내일',
    mapLabel: '영화관 위치 지도', noBranchShort: "'{region}'에는 지점이 없습니다", noBranchShortBare: '지점이 없습니다',
    noBranchLong: "{chain}는 '{region}' 지역에 지점이 없습니다. 위 목록에서 다른 지점을 선택할 수 있어요.",
    noBranchLongBare: '{chain}는 이 지역에 지점이 없습니다. 위 목록에서 다른 지점을 선택할 수 있어요.',
    summary: '영화 {movies} · 회차 {total}', at: '{at} 조회',
  },
  en: {
    pickBranch: 'Select a location', collapse: 'Collapse', moreChips: 'More +{n}', moreMovies: 'Show {n} more films',
    fetchFail: 'Lookup failed', quota: auxQuotaMessage('showtimes', 'en'), loading: 'Loading {branch}', noShowtimes: 'No showtimes (today or tomorrow)', noSearch: 'No results', tomorrow: 'Tomorrow',
    mapLabel: 'Theater map', noBranchShort: "No location in '{region}'", noBranchShortBare: 'No location',
    noBranchLong: "{chain} has no location in '{region}'. Pick another one from the list above.",
    noBranchLongBare: '{chain} has no location in this area. Pick another one from the list above.',
    summary: '{movies} films · {total} showings', at: 'as of {at}',
  },
  es: {
    pickBranch: 'Elegir sede', collapse: 'Contraer', moreChips: 'Más +{n}', moreMovies: 'Ver {n} películas más',
    fetchFail: 'Error de consulta', quota: auxQuotaMessage('showtimes', 'es'), loading: 'Cargando {branch}', noShowtimes: 'Sin funciones (hoy ni mañana)', noSearch: 'Sin resultados', tomorrow: 'Mañana',
    mapLabel: 'Mapa de cines', noBranchShort: "Sin sedes en '{region}'", noBranchShortBare: 'Sin sedes',
    noBranchLong: "{chain} no tiene sedes en '{region}'. Elige otra en la lista de arriba.",
    noBranchLongBare: '{chain} no tiene sedes en esta zona. Elige otra en la lista de arriba.',
    summary: '{movies} películas · {total} funciones', at: 'consultado {at}',
  },
  fr: {
    pickBranch: 'Choisir un cinéma', collapse: 'Réduire', moreChips: 'Plus +{n}', moreMovies: 'Voir {n} films de plus',
    fetchFail: 'Échec de la requête', quota: auxQuotaMessage('showtimes', 'fr'), loading: 'Chargement de {branch}', noShowtimes: "Aucune séance (ni aujourd'hui ni demain)", noSearch: 'Aucun résultat', tomorrow: 'Demain',
    mapLabel: 'Carte des cinémas', noBranchShort: "Aucun cinéma à '{region}'", noBranchShortBare: 'Aucun cinéma',
    noBranchLong: "{chain} n'a aucun cinéma à '{region}'. Choisissez-en un autre dans la liste ci-dessus.",
    noBranchLongBare: "{chain} n'a aucun cinéma dans cette zone. Choisissez-en un autre dans la liste ci-dessus.",
    summary: '{movies} films · {total} séances', at: 'consulté {at}',
  },
};

const pickLang = (language?: string): Lang =>
  (['ko', 'en', 'es', 'fr'].includes(language as string) ? language : 'ko') as Lang;

/** `{key}` 자리표시자를 채운다. 토막을 이어붙이지 않고 문장 단위로 쓰기 위한 것. */
const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
const CHIP_CAP = 8;    // 영화당 최초 노출 회차 수
const MIN_SKELETON = 320;

const kstYmd = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
};

// 조회 중 점 3개 바운스 (정적 "…" 대체)
const LoadingDots: React.FC = () => (
  <span className="inline-flex items-end gap-[3px] ml-1" aria-hidden>
    {[0, 1, 2].map((i) => (
      <span key={i} className="w-[3px] h-[3px] rounded-full bg-current animate-bounce" style={{ animationDelay: `${i * 0.15}s`, animationDuration: '0.9s' }} />
    ))}
  </span>
);

// ── 커스텀 드롭다운 (글래스 + 검색) ──────────────────────────
const BranchDropdown: React.FC<{ list: Branch[]; current: Branch; color: string; onPick: (b: Branch) => void; tt: Record<string, string> }> = ({ list, current, color, onPick, tt }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    setQ('');
    setTimeout(() => searchRef.current?.focus(), 0);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const filtered = useMemo(() => {
    const f = q.trim().toLowerCase();
    return f ? list.filter((x) => x.nm.toLowerCase().includes(f)) : list;
  }, [q, list]);

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 min-w-[140px] max-w-[210px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/70 dark:bg-white/5 border border-slate-200 dark:border-white/15 backdrop-blur hover:border-current transition-colors"
        style={{ color: open ? color : undefined }}
      >
        <span className="flex-1 text-left truncate text-slate-700 dark:text-slate-200">{current.nm || tt.pickBranch}</span>
        <span className={`text-[9px] opacity-60 transition-transform ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>
      {open && (
        <div className="absolute top-[calc(100%+6px)] left-0 z-30 w-[250px] max-w-[82vw] rounded-xl border border-slate-200 dark:border-white/15 bg-white/95 dark:bg-[#0e162a]/95 shadow-2xl backdrop-blur-xl overflow-hidden">
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="지점 검색"
            className="w-full px-3 py-2.5 text-xs bg-transparent text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-white/10 outline-none placeholder:text-slate-400"
          />
          <div className="max-h-[270px] overflow-y-auto p-1.5">
            {filtered.length ? filtered.map((x) => {
              const sel = x.code === current.code;
              return (
                <div
                  key={x.code}
                  onClick={() => { onPick(x); setOpen(false); }}
                  className={`px-2.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer truncate text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 ${sel ? 'font-bold' : ''}`}
                  style={sel ? { background: `color-mix(in srgb, ${color} 22%, transparent)` } : undefined}
                >
                  {x.nm}
                </div>
              );
            }) : <div className="px-2.5 py-2.5 text-xs text-slate-400">{tt.noSearch}</div>}
          </div>
        </div>
      )}
    </div>
  );
};

// 극장 색 글자 — 색이 짙어 다크 배경에 묻힌다. 다크에서만 흰색을 섞는다(라이트는 그대로)
const CHAIN_TEXT = 'text-[var(--chain)] dark:text-[color-mix(in_srgb,var(--chain)_50%,white)]';
const chainVar = (color: string) => ({ '--chain': color }) as React.CSSProperties;

// ── 회차 칩 ──────────────────────────────────────────────────
const Chip: React.FC<{ s: Showtime; color: string }> = ({ s, color }) => {
  const seat = s.total ? `${s.left}/${s.total}` : s.left ? `${s.left}석` : '';
  const low = !!(s.total && s.left / s.total < 0.15);
  return (
    <span className={`flex items-baseline gap-1.5 min-w-0 px-2 py-1 rounded-lg text-[10px] bg-slate-100/80 dark:bg-white/[0.07] border ${low ? 'border-red-400/70 dark:border-red-400/60' : 'border-slate-200 dark:border-white/10'}`}>
      <b className="text-[11.5px] font-bold text-slate-900 dark:text-white shrink-0">{s.start}</b>
      {s.screen && <u className={`no-underline text-[8.5px] font-semibold truncate flex-1 min-w-0 ${CHAIN_TEXT}`} style={chainVar(color)} title={s.screenFull || s.screen}>{s.screen}</u>}
      {seat && <em className={`not-italic text-[8.5px] shrink-0 ml-auto ${low ? 'text-red-500 dark:text-red-300' : 'text-emerald-600 dark:text-emerald-300'}`}>{seat}</em>}
    </span>
  );
};

// ── 영화 카드 ────────────────────────────────────────────────
const MovieCard: React.FC<{ m: MovieEntry; color: string; today: string; tt: Record<string, string> }> = ({ m, color, today, tt }) => {
  const [showAll, setShowAll] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const st = useMemo(() => m.showtimes.slice().sort((a, b) => (a.start || '').localeCompare(b.start || '')), [m.showtimes]);
  const visible = showAll ? st : st.slice(0, CHIP_CAP);
  const isLotte = m.chain === '롯데시네마';

  return (
    <article className="flex items-start rounded-xl overflow-hidden bg-white/60 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10">
      <div className="w-[72px] min-w-[72px] aspect-[2/3] bg-slate-100 dark:bg-white/5 flex items-center justify-center">
        {m.poster && imgOk
          ? <img src={m.poster} alt="" loading="lazy" onError={() => setImgOk(false)} className="w-full h-full object-cover" />
          : <span className="text-2xl opacity-40">🎬</span>}
      </div>
      <div className="flex-1 min-w-0 p-2.5 px-3">
        <header className="flex items-center gap-1.5 mb-1.5 flex-wrap">
          {isLotte
            ? <span className={`text-[9.5px] font-bold px-1.5 py-px rounded-full bg-white dark:bg-transparent border-[1.5px] border-current ${CHAIN_TEXT}`} style={chainVar(color)}>{m.chain}</span>
            : <span className="text-[9.5px] font-bold text-white px-2 py-0.5 rounded-full" style={{ background: color }}>{m.chain}</span>}
          {m.rating && <span className="text-[9.5px] text-red-500 dark:text-red-300 border border-red-300/50 dark:border-red-500/40 rounded px-1 py-px">{m.rating}</span>}
          <span className="text-[9.5px] text-slate-500 dark:text-slate-400 border border-slate-300/60 dark:border-white/15 rounded px-1 py-px">{m.format}</span>
          {m.date && m.date !== today && <span className="text-[9.5px] text-white rounded px-1.5 py-px" style={{ background: color }}>{tt.tomorrow}</span>}
        </header>
        <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white truncate mb-1">{m.movie}</h3>
        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mb-2">📍 {m.cinema}</p>
        {/* 칩: 모바일 1열(상영관명 잘림 방지) / 데스크톱 2열(가로 폭 활용) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {visible.map((s, i) => <Chip key={i} s={s} color={color} />)}
        </div>
        {st.length > CHIP_CAP && (
          <button
            onClick={() => setShowAll((v) => !v)}
            className="mt-1.5 w-full py-1.5 rounded-lg text-[10.5px] text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-white/20 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {showAll ? tt.collapse : fill(tt.moreChips, { n: st.length - CHIP_CAP })}
          </button>
        )}
      </div>
    </article>
  );
};

const SkeletonCard: React.FC = () => (
  <article className="flex items-start rounded-xl overflow-hidden bg-white/40 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 animate-pulse">
    <div className="w-[72px] min-w-[72px] aspect-[2/3] bg-slate-200 dark:bg-white/10" />
    <div className="flex-1 min-w-0 p-2.5 px-3">
      <div className="h-2.5 w-1/3 rounded bg-slate-200 dark:bg-white/10 mb-2" />
      <div className="h-3.5 w-3/5 rounded bg-slate-200 dark:bg-white/10 mb-2" />
      <div className="h-2 w-2/5 rounded bg-slate-200 dark:bg-white/10 mb-3" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-6 rounded-lg bg-slate-200 dark:bg-white/10" />)}
      </div>
    </div>
  </article>
);

// ── 체인 섹션 ────────────────────────────────────────────────
// initial === null 은 "사용자가 말한 지역에 이 체인 지점이 없다"는 신호다(defaultsForRegion).
// 조회를 건너뛰고 그 사실을 표시한다 — 다른 동네 기본 지점을 조회하면 그 지역 시간표처럼 읽힌다.
// 드롭다운은 남겨 사용자가 직접 고를 수 있다.
const ChainSection: React.FC<{ chainKey: ChainKey; nm: string; color: string; initial?: Branch | null; region?: string; tt: Record<string, string>; onBranch?: (chain: ChainKey, b: Branch | null) => void }> = ({ chainKey, nm, color, initial, region, tt, onBranch }) => {
  const list = useMemo(() => flatBranches(chainKey), [chainKey]);
  const noBranchForRegion = initial === null;
  const start = useMemo(() => initial?.code ? initial : (list[0] || { code: '', nm: '' }), [initial, list]);
  const [branch, setBranch] = useState<Branch | null>(noBranchForRegion ? null : start);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAllMovies, setShowAllMovies] = useState(false);
  const reqId = useRef(0);

  // 고른 지점을 위로 알린다 — 카드 위 지도 핀이 드롭다운을 따라간다
  useEffect(() => { onBranch?.(chainKey, branch); }, [chainKey, branch, onBranch]);

  useEffect(() => {
    let alive = true;
    const id = ++reqId.current;
    if (!branch) {
      // 지점 미선택(지역에 지점 없음) — 조회하지 않고, 이전 상영표가 movieContext 에 남지 않게 비운다.
      setChainShowtimes(chainKey, null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setShowAllMovies(false);
    const t0 = performance.now();
    (async () => {
      try {
        const r = await authedFetch(`/api/showtimes?chain=${chainKey}&code=${encodeURIComponent(branch.code)}&nm=${encodeURIComponent(branch.nm)}`);
        if (r.status === 401) reportClientError('auth.route', null, { status: 401, body: 'showtimes' });
        const j: Payload = await r.json();
        const wait = MIN_SKELETON - (performance.now() - t0);
        if (wait > 0) await new Promise((res) => setTimeout(res, wait));
        if (alive && id === reqId.current) {
          setPayload(j);
          setLoading(false);
          // 멀티턴 후속 질문용: 화면 표시 상영표를 클라 스토어에 적재
          setChainShowtimes(chainKey, (j.list && j.list.length)
            ? { chainName: nm, cinema: j.cinema || `${nm} ${branch.nm}`, movies: j.list.map((m) => ({ movie: m.movie, rating: m.rating, format: m.format, showtimes: m.showtimes.map((s) => ({ start: s.start, screen: s.screen, left: s.left, total: s.total })) })) }
            : null);
        }
      } catch (e: any) {
        if (alive && id === reqId.current) { setPayload({ error: e?.message || tt.fetchFail, list: [] }); setLoading(false); }
      }
    })();
    return () => { alive = false; };
  }, [chainKey, branch?.code, branch?.nm]);

  const today = kstYmd();
  const movies = payload?.list || [];
  const visibleMovies = showAllMovies ? movies : movies.slice(0, MOVIE_CAP);
  const at = payload && !loading ? new Date(Date.now() - (payload.age || 0)).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <section className="rounded-xl bg-slate-50/60 dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 border-t-2 p-3" style={{ borderTopColor: color }}>
      <div className="flex items-center gap-2 flex-wrap mb-2.5">
        <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">{nm}</h2>
        <BranchDropdown list={list} current={branch ?? { code: '', nm: tt.pickBranch }} color={color} onPick={setBranch} tt={tt} />
        <a
          href={branchUrl(chainKey, branch?.code ?? '')}
          target="_blank"
          rel="noopener noreferrer"
          title={`${nm} ${branch?.nm ?? ''} 페이지 열기`}
          className="text-[10px] text-slate-400 dark:text-slate-500 transition-colors"
          onMouseEnter={(e) => { e.currentTarget.style.color = color; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = ''; }}
        >
          <i className="fa-solid fa-arrow-up-right-from-square" />
        </a>
        <span className="inline-flex items-center text-[11px] text-slate-500 dark:text-slate-400">
          {!branch ? (region ? fill(tt.noBranchShort, { region }) : tt.noBranchShortBare)
            : loading ? <>{fill(tt.loading, { branch: branch.nm })}<LoadingDots /></>
            : payload?.reason === 'quota' ? tt.quota
            : payload?.error ? tt.fetchFail
            : `${payload?.cinema || branch.nm} · ${fill(tt.summary, { movies: payload?.movies || 0, total: payload?.total || 0 })}${at ? ` · ${fill(tt.at, { at })}` : ''}`}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {!branch
          ? <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              {region ? fill(tt.noBranchLong, { chain: nm, region }) : fill(tt.noBranchLongBare, { chain: nm })}
            </p>
          : loading
          ? <><SkeletonCard /><SkeletonCard /></>
          : payload?.reason === 'quota'
            ? <p className="text-xs text-slate-500 dark:text-slate-400 py-3">{tt.quota}</p>
          : payload?.error
            ? <p className="text-xs text-slate-500 dark:text-slate-400 py-3">{tt.fetchFail}: {payload.error}</p>
            : movies.length === 0
              ? <p className="text-xs text-slate-500 dark:text-slate-400 py-3">{tt.noShowtimes}</p>
              : visibleMovies.map((m, i) => <MovieCard key={`${m.movie}-${i}`} m={m} color={color} today={today} tt={tt} />)}
      </div>

      {!loading && movies.length > MOVIE_CAP && (
        <button
          onClick={() => setShowAllMovies((v) => !v)}
          className="mt-2 w-full py-1.5 rounded-lg text-[11.5px] font-semibold text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-white/20 hover:text-slate-700 dark:hover:text-slate-200 hover:border-current"
          style={{ borderColor: undefined }}
        >
          {showAllMovies ? tt.collapse : fill(tt.moreMovies, { n: movies.length - MOVIE_CAP })}
        </button>
      )}
    </section>
  );
};

// 지도 핀 머리글자 — 체인 색과 함께 구분
const PIN_LABEL: Record<ChainKey, string> = { cgv: 'C', lotte: 'L', mega: 'M' };

export const MovieRenderer: React.FC<{ data: MovieData; language?: Lang }> = ({ data, language = 'ko' }) => {
  const tt = T[pickLang(language)];
  const [picked, setPicked] = useState<Partial<Record<ChainKey, Branch | null>>>({});
  const onBranch = useCallback((chain: ChainKey, b: Branch | null) => {
    setPicked((prev) => (prev[chain]?.code === b?.code ? prev : { ...prev, [chain]: b }));
  }, []);
  // 체인별 고른 지점 하나씩 — 좌표표에 있는 것만 핀(없으면 지도 자체가 안 뜬다)
  const places = useMemo<MapPlace[]>(() => CHAINS.flatMap((ch) => {
    const b = picked[ch.key];
    const c = theaterCoords(ch.key, b?.code);
    return b && c ? [{ ...c, label: PIN_LABEL[ch.key], title: `${ch.nm} ${b.nm}`, color: ch.color, key: ch.key }] : [];
  }), [picked]);
  return (
    <div className="my-4 flex flex-col gap-3.5">
      <PlaceMap places={places} height={220} ariaLabel={data?.region ? `${data.region} ${tt.mapLabel}` : tt.mapLabel} />
      {CHAINS.map((ch) => (
        <ChainSection key={ch.key} chainKey={ch.key} nm={ch.nm} color={ch.color} initial={data?.defaults?.[ch.key]} region={data?.region} tt={tt} onBranch={onBranch} />
      ))}
    </div>
  );
};
