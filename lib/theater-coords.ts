/**
 * 영화관 지점 좌표 — data/theater-coords.json(만드는 법: docs/guide/db/sync-theater-coords.mjs).
 * 표에 없는 지점(못 찾았거나 표를 아직 안 만듦)은 null — 지도에서 빠질 뿐 카드는 그대로.
 */
import coordsRaw from '../data/theater-coords.json';
import { isMappable } from './geo/places';
import type { ChainKey } from './theaters';

interface CoordEntry { lat: number; lon: number }
type CoordsFile = { generatedAt: string | null; source?: string } & Record<ChainKey, Record<string, CoordEntry>>;

const coords = coordsRaw as unknown as CoordsFile;

export function theaterCoords(chain: ChainKey, code: string | undefined | null): { lat: number; lon: number } | null {
    if (!code) return null;
    const e = coords[chain]?.[code];
    return e && isMappable(e.lat, e.lon) ? { lat: e.lat, lon: e.lon } : null;
}
