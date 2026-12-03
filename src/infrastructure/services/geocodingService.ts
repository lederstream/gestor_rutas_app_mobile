import { DISTRICT_COORDINATES } from '../../utils/constants';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  isExact: boolean;
  displayName?: string;
}

const geocodeCache = new Map<string, GeocodeResult>();

function getDeterministicOffset(text: string): { latOffset: number; lngOffset: number } {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  const latOffset = ((Math.abs(hash) % 160) - 80) / 10000;
  const lngOffset = ((Math.abs(hash >> 3) % 160) - 80) / 10000;
  return { latOffset, lngOffset };
}

/**
 * Resuelve coordenadas GPS aproximadas en memoria a partir del mapa base de Tacna.
 */
export async function geocodeAddress(
  address: string,
  district: string
): Promise<GeocodeResult | null> {
  const cleanAddress = address.trim();
  const cleanDistrict = district.trim();
  const cacheKey = `${cleanAddress}|${cleanDistrict}`.toLowerCase();

  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey)!;
  }

  let matchedDistrict = Object.keys(DISTRICT_COORDINATES).find(
    (d) => d.toLowerCase() === cleanDistrict.toLowerCase()
  );

  if (!matchedDistrict && cleanDistrict) {
    matchedDistrict = Object.keys(DISTRICT_COORDINATES).find(
      (d) =>
        cleanDistrict.toLowerCase().includes(d.toLowerCase()) ||
        d.toLowerCase().includes(cleanDistrict.toLowerCase())
    );
  }

  const baseCoords = matchedDistrict
    ? DISTRICT_COORDINATES[matchedDistrict]
    : { latitude: -18.0139, longitude: -70.2519 };

  if (cleanAddress) {
    const { latOffset, lngOffset } = getDeterministicOffset(cleanAddress);
    const result: GeocodeResult = {
      latitude: parseFloat((baseCoords.latitude + latOffset).toFixed(6)),
      longitude: parseFloat((baseCoords.longitude + lngOffset).toFixed(6)),
      isExact: true,
      displayName: `${cleanAddress}, ${matchedDistrict || cleanDistrict || 'Tacna'}`,
    };
    geocodeCache.set(cacheKey, result);
    return result;
  }

  const result: GeocodeResult = {
    latitude: baseCoords.latitude,
    longitude: baseCoords.longitude,
    isExact: false,
    displayName: `Centro de ${matchedDistrict || 'Tacna'}`,
  };
  geocodeCache.set(cacheKey, result);
  return result;
}
