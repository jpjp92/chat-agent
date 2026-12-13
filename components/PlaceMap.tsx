import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isMappable, type MapPlace } from '../lib/geo/places';
import { authedFetch } from '../services/geminiService';

/**
 * 장소 카드 안 지도(카카오맵 JS SDK) — PLAN_INLINE_MAP_261213.
 * 키는 빌드에 넣지 않고 `/api/map-key`(서버 env `KAKAO_JS_API_KEY`)에서 한 번 받는다. 키가 없거나 SDK 를 못 불러오면
 * 아무것도 그리지 않는다 — 카드는 지금처럼 목록·외부 지도 링크만으로 동작한다. SDK 는 카드가 화면에 들어올 때 한 번만 불러
 * 첫 화면 JS 를 늘리지 않는다.
 */

const SDK_ID = 'kakao-map-sdk';

declare global {
    interface Window { kakao?: any }
}

let keyPromise: Promise<string> | null = null;

/** 페이지에서 한 번만 받는다(로그인 토큰 필요). 실패하면 다음 카드에서 다시 시도한다 */
function fetchMapKey(): Promise<string> {
    if (!keyPromise) {
        keyPromise = authedFetch('/api/map-key')
            .then((r) => (r.ok ? r.json() : { key: '' }))
            .then((d) => (typeof d?.key === 'string' ? d.key : ''))
            .catch(() => { keyPromise = null; return ''; });
    }
    return keyPromise;
}

/** 지도 키 — 받는 중 null, 없으면 '' */
function useMapKey(): string | null {
    const [key, setKey] = useState<string | null>(null);
    useEffect(() => {
        let alive = true;
        fetchMapKey().then((k) => { if (alive) setKey(k); });
        return () => { alive = false; };
    }, []);
    return key;
}

let sdkPromise: Promise<any> | null = null;

function loadKakaoSdk(key: string): Promise<any> {
    if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
    if (window.kakao?.maps?.Map) return Promise.resolve(window.kakao);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
        const done = () => window.kakao?.maps?.load
            ? window.kakao.maps.load(() => resolve(window.kakao))
            : reject(new Error('kakao sdk missing'));
        const existing = document.getElementById(SDK_ID) as HTMLScriptElement | null;
        if (existing) { existing.addEventListener('load', done, { once: true }); return; }
        const s = document.createElement('script');
        s.id = SDK_ID;
        // autoload=false — 스크립트 로드와 지도 모듈 초기화를 나눠, 초기화가 끝난 뒤에만 지도를 만든다
        s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
        s.async = true;
        s.onload = done;
        s.onerror = () => { sdkPromise = null; s.remove(); reject(new Error('kakao sdk load failed')); };
        document.head.appendChild(s);
    });
    return sdkPromise;
}

const DEFAULT_COLOR = '#6366F1';

const pinState = (key: string, activeKey: string | null): PinState =>
    activeKey == null ? 'normal' : key === activeKey ? 'active' : 'dim';

type PinState = 'normal' | 'active' | 'dim';

/** 같은 색 핀이 몰리면 고른 것이 안 보여서, 고른 핀은 색을 뒤집고(흰 바탕·색 테두리) 나머지는 흐리게 한다 */
function pinElement(p: MapPlace, state: PinState, onClick: () => void): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', p.title);
    btn.title = p.title;
    const color = p.color || DEFAULT_COLOR;
    const active = state === 'active';
    btn.style.cssText = [
        'display:flex', 'align-items:center', 'justify-content:center',
        `width:${active ? 32 : 24}px`, `height:${active ? 32 : 24}px`, 'border-radius:9999px',
        `background:${active ? '#fff' : color}`, `color:${active ? color : '#fff'}`,
        `font:800 ${active ? 13 : 11}px/1 system-ui,sans-serif`,
        `border:${active ? `3px solid ${color}` : '2px solid #fff'}`,
        `box-shadow:0 ${active ? '3px 10px' : '2px 6px'} rgba(15,16,41,${active ? 0.5 : 0.3})`,
        `opacity:${state === 'dim' ? 0.55 : 1}`,
        'cursor:pointer', 'padding:0', 'transform:translateY(-50%)', 'transition:all .15s',
    ].join(';');
    btn.textContent = p.label;
    btn.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return btn;
}

interface PlaceMapProps {
    places: MapPlace[];
    activeKey?: string | null;
    onSelect?: (key: string) => void;
    /** 누른 장소 — 바뀔 때마다 그 핀으로 지도 중심을 옮긴다(확대 단계는 그대로). 마우스만 올렸을 때는 옮기지 않는다 */
    panTarget?: { key: string; n: number } | null;
    /** 픽셀 높이 — 모바일 기준. 넓은 화면은 카드 폭이 넓어 같은 높이로 충분 */
    height?: number;
    ariaLabel?: string;
}

const PlaceMap: React.FC<PlaceMapProps> = ({ places, activeKey = null, onSelect, panTarget = null, height = 200, ariaLabel }) => {
    const boxRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<any>(null);
    const overlaysRef = useRef<any[]>([]);
    const [visible, setVisible] = useState(false);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);
    const mapKey = useMapKey();

    // 화면에 들어올 때만 SDK 를 부른다
    useEffect(() => {
        const el = boxRef.current;
        if (!el || !mapKey) return;
        if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
        const io = new IntersectionObserver((ents) => {
            if (ents.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
        }, { rootMargin: '200px' });
        io.observe(el);
        return () => io.disconnect();
    }, [mapKey]);

    useEffect(() => {
        if (!visible || !mapKey || mapRef.current) return;
        let alive = true;
        loadKakaoSdk(mapKey).then((kakao) => {
            if (!alive || !boxRef.current) return;
            mapRef.current = new kakao.maps.Map(boxRef.current, { center: new kakao.maps.LatLng(37.5665, 126.978), level: 5 });
            setReady(true);
        }).catch(() => { if (alive) setFailed(true); });
        return () => { alive = false; };
    }, [visible, mapKey]);

    // 핀 다시 그리기 + 모든 핀이 보이게 범위 맞춤
    useEffect(() => {
        const map = mapRef.current, kakao = window.kakao;
        if (!ready || !map || !kakao) return;
        overlaysRef.current.forEach((o) => o.setMap(null));
        overlaysRef.current = [];
        if (!places.length) return;
        const bounds = new kakao.maps.LatLngBounds();
        places.forEach((p) => {
            const pos = new kakao.maps.LatLng(p.lat, p.lon);
            const ov = new kakao.maps.CustomOverlay({
                position: pos, content: pinElement(p, pinState(p.key, activeKey), () => onSelect?.(p.key)), yAnchor: 0.5, zIndex: p.key === activeKey ? 3 : 1,
            });
            ov.setMap(map);
            overlaysRef.current.push(ov);
            bounds.extend(pos);
        });
        if (places.length === 1) { map.setLevel(4); map.setCenter(new kakao.maps.LatLng(places[0].lat, places[0].lon)); }
        else map.setBounds(bounds, 36, 36, 36, 36);
        // activeKey 는 아래 효과에서만 — 강조할 때마다 범위를 다시 맞추면 사용자가 옮긴 지도가 튄다
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, places]);

    // 강조만 바꾼다(범위는 그대로)
    useEffect(() => {
        const kakao = window.kakao;
        if (!ready || !kakao) return;
        overlaysRef.current.forEach((ov, i) => {
            const p = places[i];
            if (!p) return;
            ov.setContent(pinElement(p, pinState(p.key, activeKey), () => onSelect?.(p.key)));
            ov.setZIndex(p.key === activeKey ? 3 : 1);
        });
    }, [activeKey, ready, places, onSelect]);

    useEffect(() => {
        const map = mapRef.current, kakao = window.kakao;
        if (!ready || !map || !kakao || !panTarget) return;
        const p = places.find((x) => x.key === panTarget.key);
        if (p) map.panTo(new kakao.maps.LatLng(p.lat, p.lon));
        // places 가 바뀔 때(페이지 넘김) 옛 목표로 다시 옮기지 않게 panTarget 만 본다
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [panTarget, ready]);

    // 카드 폭이 바뀌면(사이드바 접기 등) 타일을 다시 맞춘다
    useEffect(() => {
        const el = boxRef.current;
        if (!ready || !el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => mapRef.current?.relayout());
        ro.observe(el);
        return () => ro.disconnect();
    }, [ready]);

    if (!mapKey || failed || places.length === 0) return null;
    return (
        <div
            ref={boxRef}
            role="region"
            aria-label={ariaLabel}
            data-place-map
            className="w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.04] mb-3"
            style={{ height }}
        />
    );
};

export default PlaceMap;

/**
 * 목록형 장소 카드(약국·병원·동물병원) 공통 — 현재 페이지 항목을 번호 핀으로, 핀을 누르면 목록 항목 강조·스크롤.
 * 번호는 페이지 안 순서(1부터)라 목록 왼쪽 배지와 같다. 좌표가 없는 항목은 번호도 핀도 없다.
 */
export function usePagePlaces<T extends { lat?: number; lon?: number }>(
    items: T[], page: number, pageSize: number, color: string, titleOf: (it: T) => string,
) {
    const [activeKey, setActiveKey] = useState<string | null>(null);
    const [panTarget, setPanTarget] = useState<{ key: string; n: number } | null>(null);
    const mapKey = useMapKey();
    const listRef = useRef<HTMLDivElement>(null);
    const pageItems = useMemo(() => items.slice(page * pageSize, (page + 1) * pageSize), [items, page, pageSize]);
    const keyFor = useCallback((i: number) => `${page}-${i}`, [page]);
    const places = useMemo<MapPlace[]>(() => pageItems.flatMap((it, i) => isMappable(it.lat, it.lon)
        ? [{ lat: Number(it.lat), lon: Number(it.lon), label: String(i + 1), title: titleOf(it), color, key: keyFor(i) }]
        : []), [pageItems, color, titleOf, keyFor]);
    const pan = useCallback((key: string) => setPanTarget((t) => ({ key, n: (t?.n ?? 0) + 1 })), []);
    const select = useCallback((key: string) => {
        setActiveKey(key);
        pan(key);
        listRef.current?.querySelector(`[data-place-key="${key}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [pan]);
    const show = !!mapKey && places.length > 0;
    return {
        places, activeKey, select, listRef, keyFor, panTarget,
        /** 목록 배지 번호 — 지도가 없으면 null(지금 화면 그대로) */
        labelFor: (i: number) => (show && isMappable(pageItems[i]?.lat, pageItems[i]?.lon) ? String(i + 1) : null),
        isActive: (i: number) => show && activeKey === keyFor(i),
        hover: (i: number) => { if (show && isMappable(pageItems[i]?.lat, pageItems[i]?.lon)) setActiveKey(keyFor(i)); },
        /** 목록 항목을 누르면 강조 + 지도 이동(터치 화면엔 hover 가 없어 이것이 유일한 선택) */
        focus: (i: number) => { if (show && isMappable(pageItems[i]?.lat, pageItems[i]?.lon)) { setActiveKey(keyFor(i)); pan(keyFor(i)); } },
    };
}

/** 목록 항목 이름 앞 번호 배지 — 지도 핀과 같은 색·번호 */
export const PinBadge: React.FC<{ label: string | null; color: string }> = ({ label, color }) =>
    label ? (
        <span
            aria-hidden
            className="shrink-0 inline-flex items-center justify-center w-4 h-4 rounded-full text-[9px] font-bold text-white"
            style={{ background: color }}
        >{label}</span>
    ) : null;
