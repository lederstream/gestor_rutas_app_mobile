const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const REQUEST_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

export interface RouteWeatherInfo {
  temperatureC: number;
  windSpeedKmh: number;
  weatherCode: number;
  conditionLabel: string;
  iconName: 'sunny' | 'partly-sunny' | 'cloudy' | 'rainy' | 'thunderstorm' | 'cloud-outline';
  accentColor: string;
  advisory: string;
  fetchedAt: string;
}

export const mapWmoWeatherCode = (
  code: number
): {
  label: string;
  iconName: RouteWeatherInfo['iconName'];
  accentColor: string;
} => {
  if (code === 0) {
    return { label: 'Despejado', iconName: 'sunny', accentColor: '#D97706' };
  }
  if (code === 1 || code === 2) {
    return { label: 'Parcialmente nublado', iconName: 'partly-sunny', accentColor: '#0284C7' };
  }
  if (code === 3) {
    return { label: 'Nublado', iconName: 'cloudy', accentColor: '#64748B' };
  }
  if (code === 45 || code === 48) {
    return { label: 'Neblina', iconName: 'cloud-outline', accentColor: '#64748B' };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Lluvia', iconName: 'rainy', accentColor: '#2563EB' };
  }
  if (code >= 95) {
    return { label: 'Tormenta', iconName: 'thunderstorm', accentColor: '#DC2626' };
  }
  return { label: 'Clima templado', iconName: 'partly-sunny', accentColor: '#0284C7' };
};

export const getDriverWeatherAdvisory = (
  temperatureC: number,
  weatherCode: number,
  windSpeedKmh: number
): string => {
  if (weatherCode >= 95) {
    return 'Tormenta reportada: extrema precaución y protege la carga.';
  }
  if ((weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82)) {
    return 'Calzada húmeda en ruta: reducir velocidad y cuidar empaques.';
  }
  if (temperatureC >= 28) {
    return 'Calor alto en zona: se espera mayor demanda de agua purificada.';
  }
  if (windSpeedKmh >= 30) {
    return 'Ráfagas de viento fuerte: asegura bidones y balones en tolva.';
  }
  return 'Condiciones óptimas para el recorrido en Tacna.';
};

class WeatherApiService {
  private cached: { data: RouteWeatherInfo; timestamp: number } | null = null;

  async getCurrentWeather(
    latitude: number = -18.0146,
    longitude: number = -70.2536,
    forceRefresh: boolean = false
  ): Promise<RouteWeatherInfo | null> {
    if (
      !forceRefresh &&
      this.cached &&
      Date.now() - this.cached.timestamp < CACHE_TTL_MS
    ) {
      return this.cached.data;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = `${OPEN_METEO_URL}?latitude=${latitude.toFixed(4)}&longitude=${longitude.toFixed(
        4
      )}&current=temperature_2m,weather_code,wind_speed_10m&timezone=America%2FLima`;

      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) return this.cached?.data || null;

      const json = await response.json();
      const current = json?.current;
      if (!current || typeof current.temperature_2m !== 'number') {
        return this.cached?.data || null;
      }

      const temperatureC = Math.round(current.temperature_2m);
      const windSpeedKmh = Math.round(Number(current.wind_speed_10m || 0));
      const weatherCode = Number(current.weather_code || 0);
      const mapped = mapWmoWeatherCode(weatherCode);

      const info: RouteWeatherInfo = {
        temperatureC,
        windSpeedKmh,
        weatherCode,
        conditionLabel: mapped.label,
        iconName: mapped.iconName,
        accentColor: mapped.accentColor,
        advisory: getDriverWeatherAdvisory(temperatureC, weatherCode, windSpeedKmh),
        fetchedAt: new Date().toISOString(),
      };

      this.cached = { data: info, timestamp: Date.now() };
      return info;
    } catch {
      return this.cached?.data || null;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const weatherApiService = new WeatherApiService();
