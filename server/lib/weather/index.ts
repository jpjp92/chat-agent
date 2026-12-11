/**
 * 날씨 코어 — KMA(기상청 API Hub) + OpenWeather 하이브리드.
 *
 * 설계(PLAN_WEATHER_TOOL_260706):
 *  - 격자좌표는 하드코딩 표가 아니라 `dfsXyConv(lat,lon)` LCC 공식(전국 커버). geocoding은 1회.
 *  - 한국(country=KR) → KMA(실황+단기 2콜 + 중기 2콜 병렬), 실패 시 OpenWeather 폴백. 그 외 → OpenWeather.
 *  - 국내 지명은 OWM 위치 변환 없이 `kr-places.ts` 좌표표로.
 *  - 출력은 **언어 중립 구조 데이터**(condition/note 코드 + 숫자). i18n은 클라이언트(WeatherRenderer)가 담당.
 *  - 강수: 현재 우선 + 예보 fallback + PCP 범위/미만 파싱(폭우 시 강수량 소실 방지).
 *
 * 검증 기록: DEV_260705 §4.
 */

import { findKrPlace } from './kr-places';
import { mergeDaily, midLandReg, midTmFcCandidates, parseMidDays } from './kma-mid';

// ── 공개 타입 (렌더러/툴 공용 — 언어 중립) ──────────────────────────

/** 정규화된 날씨 상태 코드. 렌더러가 이모지/라벨로 매핑. */
type WeatherCondition =
  | 'clear' | 'mostlyClear' | 'partlyCloudy' | 'cloudy' | 'overcast'
  | 'rain' | 'shower' | 'drizzle' | 'thunder'
  | 'snow' | 'rainSnow' | 'flurry' | 'fog' | 'unknown';

/** 강수 표시 상태: 지금 오는 중 / 예보상 예상 / 없음. */
type PrecipState = 'now' | 'expected' | 'none';

/** 규칙기반 안내 코드(값 포함). 렌더러가 언어별 문구로 변환. */
type WeatherNote =
  | { code: 'highPop'; value: number }
  | { code: 'currentRain'; value: number }
  | { code: 'expectedRain'; value: number }
  | { code: 'hot' }
  | { code: 'freezing' }
  | { code: 'strongWind'; value: number };

type WeatherDaily = {
  date: string;            // YYYY-MM-DD (해당 도시 로컬)
  condition: WeatherCondition;
  minTemp: number;
  maxTemp: number;
  pop: number;             // 강수확률 %
  rainMm: number;
  snowMm: number;
};

type WeatherData = {
  source: 'KMA' | 'OpenWeather';
  updatedAt: string;                 // ISO (실제 조회 시각)
  timezoneOffsetSec: number;         // 도시 로컬 tz offset (초)
  location: {
    name: string;                    // 표기용(도시명 원문/라벨)
    country: string;                 // ISO 국가코드 (KR/JP/...)
    // 해외 도시의 언어별 이름 — name 이 한국어 이름이라 영어 화면에도 "마드리드"가 나왔다. 카드·요약이 답 언어로 고른다
    names?: Partial<Record<'ko' | 'en' | 'es' | 'fr', string>>;
  };
  current: {
    temp: number;
    feelsLike: number;
    minTemp: number;
    maxTemp: number;
    humidity: number;
    pressure: number | null;
    windSpeed: number;
    windGust: number | null;
    clouds: number;                  // %
    visibilityKm: number | null;
    condition: WeatherCondition;
    precip: { state: PrecipState; mm: number; pop: number };
    observedAt: string;              // ISO
  };
  daily: WeatherDaily[];             // 최대 5일 — KMA 단기 + 중기(kma-mid.ts) / OWM 5일 (렌더러가 가변 처리)
  forecastDays: number;              // daily 길이(렌더러 note용)
  notes: WeatherNote[];
};

// ── 도시명 별칭(geocoding 질의 정규화용) ──────────
// 해외 도시 한글 별칭 — 국내 시·군은 `kr-places.ts` 좌표표가 먼저 받는다(OWM 위치 변환을 거치지 않음).
const CITY_ALIASES: Record<string, string> = {
  도쿄: 'Tokyo,JP', 오사카: 'Osaka,JP', 교토: 'Kyoto,JP', 후쿠오카: 'Fukuoka,JP',
  삿포로: 'Sapporo,JP', 베이징: 'Beijing,CN', 상하이: 'Shanghai,CN', 홍콩: 'Hong Kong,HK',
  타이베이: 'Taipei,TW', 방콕: 'Bangkok,TH', 싱가포르: 'Singapore,SG', 하노이: 'Hanoi,VN',
  호치민: 'Ho Chi Minh City,VN', 마닐라: 'Manila,PH', 자카르타: 'Jakarta,ID',
  런던: 'London,GB', 파리: 'Paris,FR', 베를린: 'Berlin,DE', 로마: 'Rome,IT',
  밀라노: 'Milan,IT', 마드리드: 'Madrid,ES', 바르셀로나: 'Barcelona,ES',
  암스테르담: 'Amsterdam,NL', 취리히: 'Zurich,CH', 빈: 'Vienna,AT', 프라하: 'Prague,CZ',
  뉴욕: 'New York,US', 뉴욕시: 'New York,US', 워싱턴: 'Washington,US',
  로스앤젤레스: 'Los Angeles,US', 엘에이: 'Los Angeles,US', 시카고: 'Chicago,US',
  샌프란시스코: 'San Francisco,US', 시애틀: 'Seattle,US', 라스베이거스: 'Las Vegas,US',
  토론토: 'Toronto,CA', 밴쿠버: 'Vancouver,CA', 시드니: 'Sydney,AU', 멜버른: 'Melbourne,AU',
  오클랜드: 'Auckland,NZ',
};

const KMA_BASE = 'https://apihub.kma.go.kr/api';

function openWeatherKey() {
  return process.env.OPENWEATHER_API_KEY || process.env.OPENWEATHER_KEY;
}
function kmaKey() {
  return process.env.KMA_API_KEY;
}

/**
 * 이 이름이 우리가 아는 도시인가 — 라우터의 날씨 후속 판정(`weather-followup.ts`)이 쓴다.
 * 별칭 표를 그대로 재사용해 **사전이 따로 늙지 않게** 한다(복사 금지).
 * 여기 없는 지명(순천·구미…)은 `false`지만, 호출부가 그걸 "도시 아님"이 아니라
 * "확신 없음"으로 다뤄야 한다 — 이 표는 allowlist가 아니라 geocoding 별칭이다.
 */
// 시·군 이름이지만 평소엔 일반 명사인 말 — "영양은?"·"장수는?" 을 지명 후속으로 잡지 않는다
const COMMON_NOUN_PLACES = new Set(['영양', '장수', '고산', '성산', '한남', '보은', '의성', '청송', '금산']);
export function isKnownCityName(name: string): boolean {
  const n = normalizeCityInput(name);
  if (COMMON_NOUN_PLACES.has(n)) return false;
  return !!(findKrPlace(n) || CITY_ALIASES[n] || CITY_ALIASES[compactCity(n)]);
}

function normalizeCityInput(city: string) {
  return city.trim().replace(/\s+/g, ' ').slice(0, 80);
}
function compactCity(city: string) {
  return normalizeCityInput(city).replace(/\s+/g, '').toLowerCase();
}
function cityAliasQuery(city: string): string | undefined {
  const normalized = normalizeCityInput(city);
  return CITY_ALIASES[normalized] || CITY_ALIASES[compactCity(normalized)];
}

// ── KMA 위경도 → 격자 변환 (Lambert Conformal Conic, 기상청 공식 샘플) ──
// scripts/test-weather-hybrid.ts에서 서울 60,127 · 부산 98,76 등 레퍼런스 값과 일치 검증.
function dfsXyConv(lat: number, lon: number) {
  const RE = 6371.00877, GRID = 5.0;
  const SLAT1 = 30, SLAT2 = 60, OLON = 126, OLAT = 38, XO = 43, YO = 136;
  const D = Math.PI / 180, re = RE / GRID;
  const s1 = SLAT1 * D, s2 = SLAT2 * D, ol = OLON * D, oa = OLAT * D;
  const sn = Math.log(Math.cos(s1) / Math.cos(s2))
    / Math.log(Math.tan(Math.PI * 0.25 + s2 * 0.5) / Math.tan(Math.PI * 0.25 + s1 * 0.5));
  const sf = Math.pow(Math.tan(Math.PI * 0.25 + s1 * 0.5), sn) * Math.cos(s1) / sn;
  const ro = re * sf / Math.pow(Math.tan(Math.PI * 0.25 + oa * 0.5), sn);
  const ra = re * sf / Math.pow(Math.tan(Math.PI * 0.25 + lat * D * 0.5), sn);
  let theta = lon * D - ol;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return {
    nx: Math.floor(ra * Math.sin(theta) + XO + 0.5),
    ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5),
  };
}

// ── KST / base_time 슬롯팅 ──────────────────────────────────────────
function formatKst(date: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    ymd: `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}`,
    h: p(date.getUTCHours()),
  };
}
function latestHourlyBase() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  now.setUTCMinutes(0, 0, 0);
  now.setUTCHours(now.getUTCHours() - 1);
  const { ymd, h } = formatKst(now);
  return { baseDate: ymd, baseTime: `${h}00` };
}
function latestVillageForecastBase() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const slots = ['0200', '0500', '0800', '1100', '1400', '1700', '2000', '2300'];
  const cur = now.getUTCHours() * 60 + now.getUTCMinutes();
  const avail = slots
    .map(s => ({ s, m: Number(s.slice(0, 2)) * 60 + Number(s.slice(2)) + 20 }))
    .filter(i => cur >= i.m);
  if (!avail.length) now.setUTCDate(now.getUTCDate() - 1);
  return { baseDate: formatKst(now).ymd, baseTime: avail.at(-1)?.s || '2300' };
}
function isoFromKst(ymd: string, hm: string) {
  const y = Number(ymd.slice(0, 4)), mo = Number(ymd.slice(4, 6)), d = Number(ymd.slice(6, 8));
  const h = Number(hm.slice(0, 2)), mi = Number(hm.slice(2, 4) || 0);
  return new Date(Date.UTC(y, mo - 1, d, h - 9, mi)).toISOString();
}
function dateFromYmd(ymd: string) {
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
}

// ── 값 파싱: KMA PCP 범위/미만/없음 문자열 안전 처리(폭우 강수량 소실 방지) ──
function numericValue(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (text.includes('없음')) return 0;
  const range = text.match(/(-?\d+(?:\.\d+)?)\s*~\s*(-?\d+(?:\.\d+)?)/);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  const first = text.match(/-?\d+(?:\.\d+)?/);
  if (!first) return null;
  const parsed = Number(first[0]);
  if (!Number.isFinite(parsed)) return null;
  if (text.includes('미만')) return parsed / 2;
  return parsed;
}

// ── 상태 코드 정규화 ────────────────────────────────────────────────
function kmaCondition(pty: number, sky: number): WeatherCondition {
  switch (pty) {
    case 1: case 5: return 'rain';       // 비 / 빗방울
    case 4: return 'shower';             // 소나기
    case 2: case 6: return 'rainSnow';   // 비/눈 · 빗방울눈날림
    case 3: return 'snow';               // 눈
    case 7: return 'flurry';             // 눈날림
  }
  if (sky === 4) return 'overcast';      // 흐림
  if (sky === 3) return 'cloudy';        // 구름많음
  return 'clear';                        // 맑음
}
// OpenWeather weather[0].id → 상태 (https://openweathermap.org/weather-conditions)
function owmCondition(id: number): WeatherCondition {
  if (id >= 200 && id < 300) return 'thunder';
  if (id >= 300 && id < 400) return 'drizzle';
  if (id === 511) return 'snow';
  if (id >= 500 && id < 505) return id >= 502 ? 'rain' : 'rain';
  if (id === 520 || id === 521 || id === 522 || id === 531) return 'shower';
  if (id >= 500 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return (id === 611 || id === 612 || id === 613 || id === 615 || id === 616) ? 'rainSnow' : 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return 'clear';
  if (id === 801) return 'mostlyClear';
  if (id === 802) return 'partlyCloudy';
  if (id === 803) return 'cloudy';
  if (id === 804) return 'overcast';
  return 'unknown';
}

// ── OpenWeather ─────────────────────────────────────────────────────
type OwmEntry = {
  dt: number;
  main: { temp: number; feels_like: number; temp_min: number; temp_max: number; humidity: number; pressure: number };
  weather: Array<{ id: number; main: string; description: string; icon: string }>;
  wind?: { speed: number; gust?: number };
  clouds?: { all: number };
  pop?: number;
  rain?: { '1h'?: number; '3h'?: number };
  snow?: { '1h'?: number; '3h'?: number };
  visibility?: number;
};

// 외부 API가 멈추면 함수 최대 실행 시간까지 매달린다 → 툴 실행엔 상위 타임아웃이 없으므로
// per-fetch로 끊는다. KMA 정상 응답은 ~2~3.6s 라 8s면 정상 응답은 안 잘리고 행만 차단한다.
const OWM_FETCH_TIMEOUT_MS = 8_000;
// 11-25 측정: 단기예보 최대 3.45s(30회, 19시), 오전엔 간헐적으로 9.5s+ 시간 초과. 5s 면 정상 응답은 안 끊고
// 느릴 땐 OWM 폴백까지 4s 빨라진다. 느린 응답은 아래 로그로 운영 분포를 본다(DEV_261125 §11).
const KMA_FETCH_TIMEOUT_MS = 5_000;
const KMA_SLOW_LOG_MS = 3_000;
// 중기는 단기와 병렬이고 없어도 카드가 나간다 — 단기보다 오래 기다리게 하지 않는다
const KMA_MID_TIMEOUT_MS = 4_000;

// 현재·예보는 캐시하지 않는다. `next.revalidate` 는 만료 뒤 첫 요청에 **오래된 캐시를 그대로 주고** 뒤에서 갱신한다
// (stale-while-revalidate). 서울은 평소 KMA 가 답해 OWM 캐시가 안 갱신되다가, KMA 시간 초과 폴백 때 3일 전
// (11-22) 응답이 오늘 카드로 나갔다 → DEV_261125 §7. 좌표 변환(geocode)만 캐시한다 — 바뀌지 않는 값이다.
async function fetchOwm<T>(url: string, { cacheable = false }: { cacheable?: boolean } = {}): Promise<T> {
  const cacheOpt = cacheable ? { next: { revalidate: 86_400 } } : { cache: 'no-store' };
  const res = await fetch(url, { ...cacheOpt, signal: AbortSignal.timeout(OWM_FETCH_TIMEOUT_MS) } as any);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || `OpenWeather request failed (${res.status})`);
  return data as T;
}

type Resolved = { input: string; label: string; name: string; country: string; lat: number; lon: number; midTaReg?: string; names?: WeatherData['location']['names'] };

async function geocode(city: string, apiKey: string): Promise<Resolved> {
  const normalized = normalizeCityInput(city);
  const kr = findKrPlace(normalized);
  if (kr) return { input: normalized, label: kr.label, name: kr.label, country: 'KR', lat: kr.lat, lon: kr.lon, midTaReg: kr.midTaReg };
  const query = cityAliasQuery(normalized) || normalized;
  const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(query)}&limit=1&appid=${apiKey}`;
  const geo = await fetchOwm<Array<{ name: string; local_names?: Record<string, string>; lat: number; lon: number; country: string }>>(url, { cacheable: true });
  const match = geo[0];
  if (!match) {
    const err: any = new Error('도시를 찾지 못했습니다.');
    err.status = 404; err.code = 'CITY_NOT_FOUND';
    throw err;
  }
  return {
    input: normalized,
    label: match.local_names?.ko || match.name,
    name: match.name,
    names: {
      ko: match.local_names?.ko || match.name,
      en: match.local_names?.en || match.name,
      es: match.local_names?.es || match.local_names?.en || match.name,
      fr: match.local_names?.fr || match.local_names?.en || match.name,
    },
    country: match.country,
    lat: match.lat,
    lon: match.lon,
  };
}

function localDate(epochSeconds: number, tzSeconds = 0) {
  return new Date((epochSeconds + tzSeconds) * 1000).toISOString().slice(0, 10);
}
function dominant(entries: OwmEntry[]) {
  const counts = new Map<number, number>();
  for (const e of entries) {
    const id = e.weather?.[0]?.id;
    if (id == null) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : 800;
}
function summarizeOwmDaily(list: OwmEntry[], tzSeconds: number): WeatherDaily[] {
  const grouped = new Map<string, OwmEntry[]>();
  for (const e of list) {
    const date = localDate(e.dt, tzSeconds);
    grouped.set(date, [...(grouped.get(date) || []), e]);
  }
  return [...grouped.entries()].slice(0, 5).map(([date, entries]) => {
    const temps = entries.flatMap(e => [e.main.temp_min, e.main.temp_max]);
    const pop = Math.max(...entries.map(e => e.pop || 0));
    const rain = entries.reduce((s, e) => s + (e.rain?.['3h'] || 0), 0);
    const snow = entries.reduce((s, e) => s + (e.snow?.['3h'] || 0), 0);
    return {
      date,
      condition: owmCondition(dominant(entries)),
      minTemp: Math.round(Math.min(...temps)),
      maxTemp: Math.round(Math.max(...temps)),
      pop: Math.round(pop * 100),
      rainMm: Number(rain.toFixed(1)),
      snowMm: Number(snow.toFixed(1)),
    };
  });
}

function buildNotes(opts: { pop: number; currentPrecip: number; expectedPrecip: number; temp: number; wind: number }): WeatherNote[] {
  const notes: WeatherNote[] = [];
  if (opts.pop >= 50) notes.push({ code: 'highPop', value: opts.pop });
  if (opts.currentPrecip > 0) notes.push({ code: 'currentRain', value: Number(opts.currentPrecip.toFixed(1)) });
  else if (opts.expectedPrecip > 0) notes.push({ code: 'expectedRain', value: Number(opts.expectedPrecip.toFixed(1)) });
  if (opts.temp >= 30) notes.push({ code: 'hot' });
  else if (opts.temp <= 0) notes.push({ code: 'freezing' });
  if (opts.wind >= 8) notes.push({ code: 'strongWind', value: Number(opts.wind.toFixed(1)) });
  return notes;
}

function precipOf(current: number, expected: number, pop: number): { state: PrecipState; mm: number; pop: number } {
  if (current > 0) return { state: 'now', mm: Number(current.toFixed(1)), pop };
  if (expected > 0) return { state: 'expected', mm: Number(expected.toFixed(1)), pop };
  return { state: 'none', mm: 0, pop };
}

async function buildOpenWeatherData(resolved: Resolved, apiKey: string): Promise<WeatherData> {
  const params = `lat=${resolved.lat}&lon=${resolved.lon}&appid=${apiKey}&units=metric`;
  const [current, forecast] = await Promise.all([
    fetchOwm<OwmEntry & { name: string; sys?: { country?: string }; timezone?: number }>(`https://api.openweathermap.org/data/2.5/weather?${params}`),
    fetchOwm<{ city?: { timezone?: number; country?: string }; list?: OwmEntry[] }>(`https://api.openweathermap.org/data/2.5/forecast?${params}`),
  ]);
  const tz = current.timezone ?? forecast.city?.timezone ?? 0;
  const daily = summarizeOwmDaily(forecast.list || [], tz);
  const curRain = (current.rain?.['1h'] || 0) + (current.snow?.['1h'] || 0);
  // 예보 목록은 지금 이후 3시간 칸만 와서 밤 21시(현지)가 지나면 daily[0] 이 내일이다.
  // 카드의 '오늘' 값(강수량·강수확률·최고·최저)은 daily[0] 이 오늘 날짜일 때만 쓴다.
  const today = daily[0]?.date === localDate(current.dt, tz) ? daily[0] : undefined;
  const expected = (today?.rainMm || 0) + (today?.snowMm || 0);
  const pop = today?.pop ?? 0;
  const wind = Number((current.wind?.speed || 0).toFixed(1));
  const temp = Math.round(current.main.temp);
  // current.main.temp_min/max 는 하루 최고·최저가 아니라 이 시각 관측소 간 편차라 현재 기온과 거의 같다.
  const minTemp = Math.min(today?.minTemp ?? temp, temp);
  const maxTemp = Math.max(today?.maxTemp ?? temp, temp);
  return {
    source: 'OpenWeather',
    updatedAt: new Date().toISOString(),
    timezoneOffsetSec: tz,
    location: {
      name: resolved.label || current.name || resolved.input,
      country: current.sys?.country || forecast.city?.country || resolved.country || '',
      ...(resolved.names ? { names: resolved.names } : {}),
    },
    current: {
      temp,
      feelsLike: Math.round(current.main.feels_like),
      minTemp,
      maxTemp,
      humidity: current.main.humidity,
      pressure: current.main.pressure ?? null,
      windSpeed: wind,
      windGust: current.wind?.gust ? Number(current.wind.gust.toFixed(1)) : null,
      clouds: current.clouds?.all || 0,
      visibilityKm: current.visibility ? Number((current.visibility / 1000).toFixed(1)) : null,
      condition: owmCondition(current.weather?.[0]?.id ?? 800),
      precip: precipOf(curRain, expected, pop),
      observedAt: new Date(current.dt * 1000).toISOString(),
    },
    daily,
    forecastDays: daily.length,
    notes: buildNotes({ pop, currentPrecip: curRain, expectedPrecip: expected, temp, wind }),
  };
}

// ── KMA ─────────────────────────────────────────────────────────────
type KmaItem = Record<string, string | number | undefined>;

async function fetchKma(path: string, query: Record<string, string>, timeoutMs = KMA_FETCH_TIMEOUT_MS) {
  const apiKey = kmaKey();
  if (!apiKey) {
    const err: any = new Error('KMA_API_KEY가 없습니다.');
    err.code = 'KMA_CONFIG_MISSING';
    throw err;
  }
  const params = new URLSearchParams({ ...query, authKey: apiKey });
  const op = path.split('/').pop();
  const startedAt = Date.now();
  let res: Response, text: string;
  try {
    res = await fetch(`${KMA_BASE}${path}?${params.toString()}`, {
      headers: { Accept: 'application/json,*/*', 'User-Agent': 'chat-agent-weather/1.0' },
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(timeoutMs),
    } as any);
    text = await res.text();
  } catch (error: any) {
    console.warn(`[weather] KMA 지연 ${op} ${Date.now() - startedAt}ms ${error?.name === 'TimeoutError' ? 'timeout' : 'error'}`);
    throw error;
  }
  const ms = Date.now() - startedAt;
  if (ms >= KMA_SLOW_LOG_MS) console.warn(`[weather] KMA 지연 ${op} ${ms}ms ok`);
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error(`KMA JSON 파싱 실패 (${res.status})`); }
  const header = data?.response?.header;
  if (!res.ok || (header && header.resultCode !== '00')) {
    throw new Error(header?.resultMsg || `KMA request failed (${res.status})`);
  }
  return data;
}
function kmaItems(json: any): KmaItem[] {
  const item = json?.response?.body?.items?.item;
  if (!item) return [];
  return Array.isArray(item) ? item : [item];
}
function kmaCategoryMap(rows: KmaItem[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const row of rows) {
    const c = String(row.category || '');
    if (c) values[c] = String(row.obsrValue ?? '');
  }
  return values;
}
function groupKmaForecast(rows: KmaItem[]) {
  const grouped = new Map<string, { fcstDate: string; fcstTime: string; values: Record<string, string> }>();
  for (const row of rows) {
    const fcstDate = String(row.fcstDate || ''), fcstTime = String(row.fcstTime || ''), category = String(row.category || '');
    if (!fcstDate || !fcstTime || !category) continue;
    const key = `${fcstDate}${fcstTime}`;
    const entry = grouped.get(key) || { fcstDate, fcstTime, values: {} };
    entry.values[category] = String(row.fcstValue ?? '');
    grouped.set(key, entry);
  }
  return [...grouped.values()].sort((a, b) => `${a.fcstDate}${a.fcstTime}`.localeCompare(`${b.fcstDate}${b.fcstTime}`));
}
// 단기예보 마지막 날은 몇 시간만 온다(11-28 TMP 8개, 11-29 자정 1개) — TMN·TMX 둘 다 있거나 이만큼 있어야 하루 값
const KMA_DAY_MIN_HOURS = 20;
function summarizeKmaDaily(villageRows: KmaItem[]): (WeatherDaily & { complete: boolean })[] {
  const byDate = new Map<string, Record<string, string>[]>();
  for (const row of groupKmaForecast(villageRows)) {
    const date = dateFromYmd(row.fcstDate);
    byDate.set(date, [...(byDate.get(date) || []), row.values]);
  }
  return [...byDate.entries()].map(([date, entries]) => {
    const temps = entries.map(v => numericValue(v.TMP)).filter((v): v is number => v !== null);
    const pop = entries.map(v => numericValue(v.POP)).filter((v): v is number => v !== null);
    const rain = entries.map(v => numericValue(v.PCP)).filter((v): v is number => v !== null);
    const snow = entries.map(v => numericValue(v.SNO)).filter((v): v is number => v !== null);
    // 02시 발표에서 붙인 TMN·TMX 행은 기온 한 줄뿐이라 하늘 상태 대표로 고르지 않는다(fillTodayMinMax).
    const sky = entries.filter(v => v.SKY !== undefined);
    const rep = sky.find(v => Number(v.PTY || 0) > 0) || sky[Math.floor(sky.length / 2)] || {};
    const tmn = entries.map(v => numericValue(v.TMN)).find((v): v is number => v !== null);
    const tmx = entries.map(v => numericValue(v.TMX)).find((v): v is number => v !== null);
    // TMN·TMX 는 예보값이라 실제 시간별 기온이 그 밖으로 나가기도 한다(밤에 아침 최저보다 내려감) — 범위를 넓힌다.
    const lo = Math.min(tmn ?? Infinity, ...temps), hi = Math.max(tmx ?? -Infinity, ...temps);
    const minTemp = Number.isFinite(lo) ? lo : 0;
    const maxTemp = Number.isFinite(hi) ? hi : minTemp;
    return {
      date,
      condition: kmaCondition(Number(rep.PTY || 0), Number(rep.SKY || 1)),
      minTemp: Math.round(minTemp),
      maxTemp: Math.round(maxTemp),
      pop: pop.length ? Math.max(0, ...pop) : 0,
      rainMm: Number(rain.reduce((s, v) => s + v, 0).toFixed(1)),
      snowMm: Number(snow.reduce((s, v) => s + v, 0).toFixed(1)),
      complete: (tmn !== undefined && tmx !== undefined) || temps.length >= KMA_DAY_MIN_HOURS,
    };
  });
}

/** 중기 육상·기온 — 최근 발표가 아직 비면(NO_DATA) 직전 발표. 실패는 빈 배열(카드는 단기 일수로 나간다). */
async function fetchMidDaily(taReg: string | undefined): Promise<WeatherDaily[]> {
  if (!taReg) return [];
  const get = (op: string, regId: string, tmFc: string) =>
    fetchKma(`/typ02/openApi/MidFcstInfoService/${op}`, { pageNo: '1', numOfRows: '10', dataType: 'JSON', regId, tmFc }, KMA_MID_TIMEOUT_MS)
      .then(j => kmaItems(j)[0] ?? {});
  for (const tmFc of midTmFcCandidates()) {
    try {
      const [land, ta] = await Promise.all([get('getMidLandFcst', midLandReg(taReg), tmFc), get('getMidTa', taReg, tmFc)]);
      return parseMidDays(land, ta, tmFc);
    } catch (error: any) {
      if (!/NO_DATA/.test(String(error?.message))) {
        console.warn('[weather] KMA 중기 실패 → 단기만:', taReg, error?.name === 'TimeoutError' ? 'timeout' : error?.message);
        return [];
      }
    }
  }
  return [];
}

/**
 * 오늘 최저·최고(TMN 06시·TMX 15시)는 그 시각 이전 발표에만 들어 있다. 오후·저녁 발표만 쓰면 오늘 항목이
 * 남은 몇 시간의 TMP 뿐이라 "오늘 13~14°" 처럼 일교차가 사라진다(실측 10-19 21시: 20시 발표 TMP 3개, 실제 11~20°).
 * 최신 발표에 오늘 TMN·TMX 가 없으면 오늘 02시 발표에서 그 두 줄만 가져와 붙인다. 실패하면 기존 값 그대로.
 */
async function fillTodayMinMax(rows: KmaItem[], base: { baseDate: string; baseTime: string }, nx: number, ny: number) {
  const today = formatKst(new Date(Date.now() + 9 * 3600 * 1000)).ymd;
  const has = (cat: string) => rows.some(r => String(r.fcstDate) === today && r.category === cat);
  if (base.baseDate !== today || base.baseTime === '0200' || (has('TMN') && has('TMX'))) return;
  try {
    const early = kmaItems(await fetchKma('/typ02/openApi/VilageFcstInfoService_2.0/getVilageFcst', {
      pageNo: '1', numOfRows: '400', dataType: 'JSON',
      base_date: today, base_time: '0200', nx: String(nx), ny: String(ny),
    }));
    for (const r of early) {
      if (String(r.fcstDate) === today && (r.category === 'TMN' || r.category === 'TMX') && !has(String(r.category))) rows.push(r);
    }
  } catch { /* 보조 조회 실패 — 남은 시간 TMP 로 계산한 값을 쓴다 */ }
}

async function buildKmaData(resolved: Resolved): Promise<WeatherData> {
  const { nx, ny } = dfsXyConv(resolved.lat, resolved.lon);
  const hourly = latestHourlyBase();
  const village = latestVillageForecastBase();

  const midDaily = fetchMidDaily(resolved.midTaReg);   // 단기와 병렬 — 자체에서 실패를 삼킨다
  const [nowcast, villageForecast] = await Promise.all([
    fetchKma('/typ02/openApi/VilageFcstInfoService_2.0/getUltraSrtNcst', {
      pageNo: '1', numOfRows: '1000', dataType: 'JSON',
      base_date: hourly.baseDate, base_time: hourly.baseTime, nx: String(nx), ny: String(ny),
    }),
    fetchKma('/typ02/openApi/VilageFcstInfoService_2.0/getVilageFcst', {
      pageNo: '1', numOfRows: '1200', dataType: 'JSON',
      base_date: village.baseDate, base_time: village.baseTime, nx: String(nx), ny: String(ny),
    }),
  ]);

  const nowRows = kmaItems(nowcast);
  const villageRows = kmaItems(villageForecast);
  await fillTodayMinMax(villageRows, village, nx, ny);
  // KMA가 200이지만 데이터가 비는 경우(격자 밖·base_time 미스 등) → 0°C 유령카드 대신 폴백 유도.
  if (nowRows.length === 0 && villageRows.length === 0) {
    throw new Error('KMA 응답에 관측/예보 데이터가 없습니다 (빈 items)');
  }
  const cur = kmaCategoryMap(nowRows);
  const firstForecast = groupKmaForecast(villageRows).find(e => e.values.SKY !== undefined)?.values || {};
  const today = dateFromYmd(formatKst(new Date(Date.now() + 9 * 3600 * 1000)).ymd);
  const daily = mergeDaily(summarizeKmaDaily(villageRows), await midDaily, today);

  // 23시 발표 단기예보는 내일 0시부터라 그 무렵엔 daily[0] 이 내일이다 — '오늘' 값은 날짜가 맞을 때만 쓴다.
  const todayDaily = daily[0]?.date === today ? daily[0] : undefined;
  const temp = Math.round(numericValue(cur.T1H) ?? todayDaily?.maxTemp ?? 0);
  // 카드 머리 범위와 예보 첫 칸(오늘)이 같은 숫자를 보이도록 현재 기온도 오늘 범위에 넣는다.
  if (todayDaily) { todayDaily.minTemp = Math.min(todayDaily.minTemp, temp); todayDaily.maxTemp = Math.max(todayDaily.maxTemp, temp); }
  // 실황 REH 가 비면 단기예보 첫 칸의 REH(습도)로 — 전엔 강수확률(pop)을 습도 자리에 넣었다.
  const humidity = Math.round(numericValue(cur.REH) ?? numericValue(firstForecast.REH) ?? 0);
  const wind = Number((numericValue(cur.WSD) ?? 0).toFixed(1));
  const curRain = numericValue(cur.RN1) ?? 0;
  const pty = Number(cur.PTY || firstForecast.PTY || 0);
  const sky = Number(firstForecast.SKY || 1);
  const expected = (todayDaily?.rainMm || 0) + (todayDaily?.snowMm || 0);
  const pop = todayDaily?.pop ?? 0;
  const observedDate = String(nowRows[0]?.baseDate || hourly.baseDate);
  const observedTime = String(nowRows[0]?.baseTime || hourly.baseTime);

  return {
    source: 'KMA',
    updatedAt: new Date().toISOString(),
    timezoneOffsetSec: 32400,
    location: { name: resolved.label || resolved.input, country: 'KR' },
    current: {
      temp,
      feelsLike: temp,               // KMA 실황엔 체감온도 없음 → 기온과 동일
      minTemp: todayDaily?.minTemp ?? temp,
      maxTemp: todayDaily?.maxTemp ?? temp,
      humidity,
      pressure: null,
      windSpeed: wind,
      windGust: null,
      clouds: sky === 4 ? 100 : sky === 3 ? 70 : 0,
      visibilityKm: null,
      condition: kmaCondition(pty, sky),
      precip: precipOf(curRain, expected, pop),
      observedAt: isoFromKst(observedDate, observedTime),
    },
    daily,
    forecastDays: daily.length,
    notes: buildNotes({ pop, currentPrecip: curRain, expectedPrecip: expected, temp, wind }),
  };
}

// ── 관측 신선도 ──────────────────────────────────────────────────────
// 캐시·공급자 지연 어느 쪽이든 오래된 관측을 "지금 날씨"로 내보내지 않는다. 실황은 정시 발표(KMA)·10분 주기(OWM)라
// 3시간이면 정상 응답은 걸리지 않는다.
export const WEATHER_MAX_OBSERVATION_AGE_MS = 3 * 60 * 60 * 1000;

/** 관측 시각이 너무 오래됐거나(또는 읽을 수 없으면) true. 미래 시각은 시계 차이로 보고 통과시킨다. */
export function isStaleObservation(observedAtIso: string | null | undefined, now: Date = new Date()): boolean {
  const t = Date.parse(observedAtIso ?? '');
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t > WEATHER_MAX_OBSERVATION_AGE_MS;
}

const assertFresh = (data: WeatherData): WeatherData => {
  if (isStaleObservation(data.current?.observedAt)) {
    const err: any = new Error(`관측 시각이 오래됐습니다(${data.source})`);
    err.code = 'WEATHER_STALE';
    throw err;
  }
  return data;
};

// ── 진입점 ──────────────────────────────────────────────────────────
export async function buildWeatherData(city: string): Promise<WeatherData> {
  const apiKey = openWeatherKey();
  if (!apiKey) {
    const err: any = new Error('날씨 서비스 설정(OPENWEATHER_API_KEY)이 없습니다.');
    err.status = 500; err.code = 'WEATHER_CONFIG_MISSING';
    throw err;
  }
  const normalized = normalizeCityInput(city || 'Seoul');
  const resolved = await geocode(normalized, apiKey);   // geocoding 1회 (lat/lon/country)

  if (resolved.country === 'KR' && kmaKey()) {
    try {
      return assertFresh(await buildKmaData(resolved));
    } catch (error: any) {
      console.warn('[weather] KMA 실패 → OpenWeather 폴백:', resolved.label, error?.code ?? error?.message);
      return assertFresh(await buildOpenWeatherData(resolved, apiKey));
    }
  }
  return assertFresh(await buildOpenWeatherData(resolved, apiKey));
}
