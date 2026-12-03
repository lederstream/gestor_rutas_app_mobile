import { calculateDistanceKm } from '../../utils/routeOptimizer';

const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';
const REQUEST_TIMEOUT_MS = 7000;

export interface RoadRouteResult {
  distanceKm: number;
  durationMin: number;
  distanceLabel: string;
  coordinates: Array<[number, number]>; // [lat, lng] para Leaflet polyline
  source: 'OSRM' | 'FALLBACK';
}

export const formatRoadDistanceLabel = (distanceKm: number): string => {
  if (!isFinite(distanceKm) || distanceKm < 0) return '0 m';
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
};

export const parseOsrmRouteResponse = (json: any): RoadRouteResult | null => {
  if (!json || json.code !== 'Ok' || !Array.isArray(json.routes) || json.routes.length === 0) {
    return null;
  }
  const route = json.routes[0];
  const distanceMeters = Number(route.distance);
  const durationSeconds = Number(route.duration);
  const geoCoords = route.geometry?.coordinates;

  if (!isFinite(distanceMeters) || !isFinite(durationSeconds)) {
    return null;
  }

  const distanceKm = Math.max(0.05, distanceMeters / 1000);
  const durationMin = Math.max(1, Math.round(durationSeconds / 60));

  // GeoJSON usa [lng, lat]; Leaflet espera [lat, lng]
  const coordinates: Array<[number, number]> = Array.isArray(geoCoords)
    ? geoCoords
        .filter((pt: any) => Array.isArray(pt) && pt.length >= 2)
        .map((pt: [number, number]) => [Number(pt[1]), Number(pt[0])])
    : [];

  return {
    distanceKm,
    durationMin,
    distanceLabel: formatRoadDistanceLabel(distanceKm),
    coordinates,
    source: 'OSRM',
  };
};

class OsrmRoutingService {
  private cache = new Map<string, RoadRouteResult>();

  private buildCacheKey(fromLat: number, fromLng: number, toLat: number, toLng: number): string {
    return `${fromLat.toFixed(4)},${fromLng.toFixed(4)}->${toLat.toFixed(4)},${toLng.toFixed(4)}`;
  }

  async getDrivingRoute(
    fromLat: number,
    fromLng: number,
    toLat: number,
    toLng: number
  ): Promise<RoadRouteResult> {
    const cacheKey = this.buildCacheKey(fromLat, fromLng, toLat, toLng);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = `${OSRM_BASE_URL}/${fromLng},${fromLat};${toLng},${toLat}?overview=simplified&geometries=geojson`;
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (response.ok) {
        const json = await response.json();
        const parsed = parseOsrmRouteResponse(json);
        if (parsed) {
          this.cache.set(cacheKey, parsed);
          if (this.cache.size > 80) {
            const firstKey = this.cache.keys().next().value;
            if (firstKey) this.cache.delete(firstKey);
          }
          return parsed;
        }
      }
    } catch {
      // Sin conexión o timeout: usa fallback Haversine sin interrumpir el mapa
    } finally {
      clearTimeout(timeoutId);
    }

    const straightKm = calculateDistanceKm(fromLat, fromLng, toLat, toLng);
    return {
      distanceKm: straightKm,
      durationMin: Math.max(1, Math.round(straightKm * 2.5)),
      distanceLabel: formatRoadDistanceLabel(straightKm),
      coordinates: [
        [fromLat, fromLng],
        [toLat, toLng],
      ],
      source: 'FALLBACK',
    };
  }
}

export const osrmRoutingService = new OsrmRoutingService();
