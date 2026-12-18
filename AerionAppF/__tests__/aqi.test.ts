import {fetchAqiForLocation} from '../src/services/aqiService';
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

  test('falls back cleanly when AQI API is unavailable', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('Offline'));

    const reading = await fetchAqiForLocation({
      country: 'India',
      state: 'Gujarat',
      city: 'Ahmedabad',
    });

    expect(reading.city).toBe('Ahmedabad');
    expect(reading.source).toBe('fallback');
    expect(reading.aqi).toBeGreaterThan(0);
    expect(reading.advisory.category).toBe('Unhealthy for sensitive groups');

    global.fetch = originalFetch;
  });
});
