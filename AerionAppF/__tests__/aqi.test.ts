import {getLocationCoordinates} from '../src/data/locations';
import {
  fetchAqiForCoordinates,
  fetchAqiForLocation,
  fetchStationsForState,
} from '../src/services/aqiService';
import {AQI_COLORS, COLORS} from '../src/theme/theme';
import {getAqiAdvisory} from '../src/utils/aqi';

describe('AQI Advisory thresholds & service', () => {
  test('maps all 6 AQI tiers with exact copy and green-to-red ambient palette', () => {
    const good = getAqiAdvisory(35);
    expect(good.category).toBe('Good');
    expect(good.message).toBe('Air quality is good. No mask needed outdoors.');
    expect(good.backgroundColor).toBe(AQI_COLORS.goodSurface);
    expect(good.glowColor).toBe(AQI_COLORS.goodGlow);

    const moderate = getAqiAdvisory(75);
    expect(moderate.category).toBe('Moderate');
    expect(moderate.message).toBe(
      'Usually Okay. Wear a mask if you notice symptoms.',
    );
    expect(moderate.backgroundColor).toBe(AQI_COLORS.moderateSurface);

    const sensitive = getAqiAdvisory(128);
    expect(sensitive.category).toBe('Unhealthy for sensitive groups');
    expect(sensitive.message).toBe(
      'Limit prolonged outdoor activity. Consider a well-fitting mask if you must be outside.',
    );
    expect(sensitive.backgroundColor).toBe(AQI_COLORS.sensitiveSurface);

    const unhealthy = getAqiAdvisory(175);
    expect(unhealthy.category).toBe('Unhealthy');
    expect(unhealthy.message).toBe(
      'Reduce outdoor activity; wear a well-fitting mask outside.',
    );
    expect(unhealthy.backgroundColor).toBe(AQI_COLORS.unhealthySurface);

    const veryUnhealthy = getAqiAdvisory(245);
    expect(veryUnhealthy.category).toBe('Very unhealthy');
    expect(veryUnhealthy.message).toBe(
      'Avoid outdoor activity when possible. If you go out, wear a well-fitting mask.',
    );
    expect(veryUnhealthy.backgroundColor).toBe(AQI_COLORS.veryUnhealthySurface);

    const hazardous = getAqiAdvisory(340);
    expect(hazardous.category).toBe('Hazardous');
    expect(hazardous.message).toBe(
      'Stay indoors with windows closed. Avoid outdoor activity.',
    );
    expect(hazardous.backgroundColor).toBe(AQI_COLORS.hazardousSurface);
    expect(hazardous.textColor).toBe(COLORS.white);
  });

  test('rejects cleanly with offline error when AQI API is unavailable (no fake data)', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('Offline'));

    await expect(
      fetchAqiForLocation({
        country: 'India',
        state: 'Gujarat',
        city: 'Ahmedabad',
      }),
    ).rejects.toMatchObject({
      code: 'offline',
    });

    global.fetch = originalFetch;
  });

  test('fetchAqiForLocation enforces strict selected-city AQI without cross-city fallback', async () => {
    const originalFetch = global.fetch;
    const requestedUrls: string[] = [];

    global.fetch = jest.fn(async (url: string) => {
      requestedUrls.push(String(url));
      if (String(url).includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                name: 'Kadi',
                latitude: 23.2991,
                longitude: 72.3336,
                country: 'India',
                country_code: 'IN',
                admin1: 'Gujarat',
              },
            ],
          }),
        } as unknown as Response;
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({
          error: 'No live AQI monitoring station data available for Kadi.',
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    await expect(
      fetchAqiForLocation(
        {
          country: 'India',
          state: 'Gujarat',
          city: 'Kadi',
        },
        {strictOnly: true},
      ),
    ).rejects.toMatchObject({
      code: 'no-station',
    });

    const proxyCall = requestedUrls.find(u => u.includes('strictCity=1'));
    expect(proxyCall).toBeTruthy();
    expect(proxyCall).toContain('city=Kadi');
    expect(proxyCall).not.toContain('parentCity=');
    expect(proxyCall).not.toContain('allowNearest=');

    global.fetch = originalFetch;
  });

  test('Destination AQI resolves District and Nearest fallbacks using Open-Meteo admin2 and builds sourceNotice', async () => {
    const originalFetch = global.fetch;
    const requestedUrls: string[] = [];

    global.fetch = jest.fn(async (url: string) => {
      requestedUrls.push(String(url));
      if (String(url).includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                name: 'Sanand',
                latitude: 22.9923,
                longitude: 72.3818,
                country: 'India',
                country_code: 'IN',
                admin1: 'Gujarat',
                admin2: 'Ahmadābād District',
              },
            ],
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          aqi: 109,
          stationId: '8192',
          stationName: 'Maninagar, Ahmedabad, India',
          matchScope: 'district',
          matchedDistrict: 'Ahmedabad',
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const reading = await fetchAqiForLocation({
      country: 'India',
      state: 'Gujarat',
      city: 'Sanand',
    });

    expect(reading.matchScope).toBe('district');
    expect(reading.sourceNotice).toBe(
      'AQI for Sanand is unavailable. Showing air quality from your city/district (Ahmedabad).',
    );
    const proxyCall = requestedUrls.find(u => u.includes('strictCity=1'));
    expect(proxyCall).toContain('parentCity=Ahmedabad');
    expect(proxyCall).toContain('allowNearest=1');

    global.fetch = originalFetch;
  });

  test('works under Hermes runtime where URLSearchParams.set is not implemented', async () => {
    const originalFetch = global.fetch;
    const OriginalURLSearchParams = global.URLSearchParams;
    class HermesStubURLSearchParams {
      set() {
        throw new Error('URLSearchParams.set is not implemented');
      }
      toString() {
        throw new Error('URLSearchParams.toString is not implemented');
      }
    }
    (global as {URLSearchParams: unknown}).URLSearchParams =
      HermesStubURLSearchParams;

    const requestedUrls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      requestedUrls.push(String(url));
      if (String(url).includes('/stations?')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            stations: [
              {stationId: '8192', name: 'Maninagar, Ahmedabad', aqi: 105},
            ],
            cities: ['Ahmedabad'],
          }),
        } as unknown as Response;
      }
      if (String(url).includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({results: []}),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          aqi: 94,
          stationId: '8192',
          stationName: 'Maninagar, Ahmedabad, India',
          matchScope: 'exact',
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    try {
      const coordReading = await fetchAqiForCoordinates(
        {latitude: 23.0225, longitude: 72.5714},
        {
          country: 'India',
          countryCode: 'IN',
          state: 'Gujarat',
          city: 'Ahmedabad',
          localArea: 'Maninagar',
        },
      );
      expect(coordReading.aqi).toBe(94);

      const cityReading = await fetchAqiForLocation({
        country: 'India',
        countryCode: 'IN',
        state: 'Gujarat',
        city: 'Ahmedabad',
      });
      expect(cityReading.aqi).toBe(94);

      const stateStations = await fetchStationsForState('India', 'Gujarat');
      expect(stateStations.stations.length).toBe(1);

      expect(requestedUrls.some(u => u.includes('localArea=Maninagar'))).toBe(
        true,
      );
      expect(requestedUrls.some(u => u.includes('strictCity=1'))).toBe(true);
      expect(
        requestedUrls.some(u => u.includes('/stations?country=India')),
      ).toBe(true);
    } finally {
      (global as {URLSearchParams: unknown}).URLSearchParams =
        OriginalURLSearchParams;
      global.fetch = originalFetch;
    }
  });

  test('falls back to offline city coordinates and includes km distance notice when Open-Meteo misses a town', async () => {
    const offlineCoords = getLocationCoordinates('India', 'Gujarat', 'Gadhada');
    expect(offlineCoords).toBeTruthy();

    const originalFetch = global.fetch;
    const requestedUrls: string[] = [];

    global.fetch = jest.fn(async (url: string) => {
      requestedUrls.push(String(url));
      if (String(url).includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({results: []}),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          aqi: 88,
          stationId: '9999',
          stationName: 'Rajkot, Gujarat, India',
          matchScope: 'nearest',
          nearestAreaDistanceKm: 84.2,
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const reading = await fetchAqiForLocation({
      country: 'India',
      state: 'Gujarat',
      city: 'Gadhada',
    });

    expect(reading.aqi).toBe(88);
    expect(reading.matchScope).toBe('nearest');
    expect(reading.sourceNotice).toContain('84.2 km away');
    const proxyCall = requestedUrls.find(u => u.includes('strictCity=1'));
    expect(proxyCall).toContain('lat=');
    expect(proxyCall).toContain('lon=');
    expect(proxyCall).toContain('allowNearest=1');

    global.fetch = originalFetch;
  });
});
