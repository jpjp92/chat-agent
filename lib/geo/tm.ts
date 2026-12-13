/**
 * 한국 평면 좌표(EPSG:5174, Bessel 중부원점 TM) → WGS84 위경도.
 *
 * 행정안전부 인허가 데이터(동물병원 등)의 `CRD_INFO_X/Y` 가 이 좌표계다 — 강남구 두 곳을 주소 위치와
 * 대조해 5174 만 맞았다(5181 은 약 300m 어긋남, PLAN_INLINE_MAP_261213 §1). 의존성을 늘리지 않으려고
 * proj4 대신 같은 계산(TM 역변환 → 지심 좌표 → 7변수 변환)을 직접 둔다. proj4 결과와 1e-5° 이내.
 */

const BESSEL = { a: 6377397.155, f: 1 / 299.1528128 };
const WGS84 = { a: 6378137, f: 1 / 298.257223563 };
// EPSG:5174 원점·축척
const LAT0 = (38 * Math.PI) / 180;
const LON0 = (127.0028902777778 * Math.PI) / 180;
const K0 = 1;
const X0 = 200000;
const Y0 = 500000;
// proj4 의 EPSG:5174 towgs84(위치 벡터 방식): 이동 m, 회전 초, 축척 ppm
const TOWGS84 = { dx: -115.8, dy: 474.99, dz: 674.11, rx: 1.16, ry: -2.31, rz: -1.63, s: 6.43 };

const SEC = Math.PI / (180 * 3600);

function meridianArc(phi: number, a: number, e2: number): number {
    const e4 = e2 * e2, e6 = e4 * e2;
    return a * (
        (1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi
        - ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi)
        + ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi)
        - ((35 * e6) / 3072) * Math.sin(6 * phi)
    );
}

/** TM 역변환 — Bessel 타원체 위의 위경도(라디안) */
function tmInverse(x: number, y: number): [number, number] {
    const { a, f } = BESSEL;
    const e2 = 2 * f - f * f;
    const ep2 = e2 / (1 - e2);
    const e4 = e2 * e2, e6 = e4 * e2;
    const M = meridianArc(LAT0, a, e2) + (y - Y0) / K0;
    const mu = M / (a * (1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const phi1 = mu
        + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu)
        + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
        + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu)
        + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
    const sin1 = Math.sin(phi1), cos1 = Math.cos(phi1), tan1 = Math.tan(phi1);
    const C1 = ep2 * cos1 * cos1;
    const T1 = tan1 * tan1;
    const N1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
    const R1 = (a * (1 - e2)) / (1 - e2 * sin1 * sin1) ** 1.5;
    const D = (x - X0) / (N1 * K0);
    const phi = phi1 - ((N1 * tan1) / R1) * (
        (D * D) / 2
        - ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24
        + ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720
    );
    const lam = LON0 + (
        D
        - ((1 + 2 * T1 + C1) * D ** 3) / 6
        + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120
    ) / cos1;
    return [phi, lam];
}

function toEcef(phi: number, lam: number, a: number, e2: number): [number, number, number] {
    const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
    return [N * Math.cos(phi) * Math.cos(lam), N * Math.cos(phi) * Math.sin(lam), N * (1 - e2) * Math.sin(phi)];
}

function fromEcef(X: number, Y: number, Z: number, a: number, e2: number): [number, number] {
    const lam = Math.atan2(Y, X);
    const p = Math.hypot(X, Y);
    let phi = Math.atan2(Z, p * (1 - e2));
    for (let i = 0; i < 8; i++) {
        const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
        phi = Math.atan2(Z + e2 * N * Math.sin(phi), p);
    }
    return [phi, lam];
}

/**
 * EPSG:5174 (x=동, y=북, 미터) → { lat, lon } (WGS84, 도). 숫자가 아니거나 한국 범위 밖이면 null.
 */
export function tm5174ToWgs84(x: number, y: number): { lat: number; lon: number } | null {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x <= 0 || y <= 0) return null;
    const [phiB, lamB] = tmInverse(x, y);
    const eB2 = 2 * BESSEL.f - BESSEL.f ** 2;
    const [xb, yb, zb] = toEcef(phiB, lamB, BESSEL.a, eB2);
    const { dx, dy, dz } = TOWGS84;
    const rx = TOWGS84.rx * SEC, ry = TOWGS84.ry * SEC, rz = TOWGS84.rz * SEC;
    const m = 1 + TOWGS84.s * 1e-6;
    const xw = dx + m * (xb - rz * yb + ry * zb);
    const yw = dy + m * (rz * xb + yb - rx * zb);
    const zw = dz + m * (-ry * xb + rx * yb + zb);
    const eW2 = 2 * WGS84.f - WGS84.f ** 2;
    const [phi, lam] = fromEcef(xw, yw, zw, WGS84.a, eW2);
    const lat = (phi * 180) / Math.PI, lon = (lam * 180) / Math.PI;
    // 한국(제주·울릉·독도 포함) 밖이면 잘못된 값으로 본다
    if (lat < 33 || lat > 39 || lon < 124 || lon > 132) return null;
    return { lat, lon };
}
