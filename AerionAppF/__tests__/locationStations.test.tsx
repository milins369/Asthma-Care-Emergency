import React from 'react';
import {Text} from 'react-native';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {AqiAdvisoryCard} from '../src/components/AqiAdvisoryCard';
import {LocationSelector} from '../src/components/LocationSelector';
import {getAqiAdvisory} from '../src/utils/aqi';
import {
  getCanonicalCountryName,
  getCitiesForState,
  getCountries,
  getCountryCode,
  getStatesForCountry,
  resolveStateNameInCountry,
} from '../src/data/locations';
import {
  fetchAqiForCoordinates,
  fetchAqiForLocation,
  fetchStationsForState,
} from '../src/services/aqiService';
import {reverseGeocodeCoordinates} from '../src/services/locationService';

describe('World Countries, States & Area-wise AQI Stations', () => {
  test('provides all world countries, ISO codes, aliases, states, and offline cities via country-state-city', () => {
    const countries = getCountries();
    expect(countries.length).toBeGreaterThanOrEqual(250);
    expect(countries).toContain('India');
    expect(countries).toContain('United States');
    expect(countries).toContain('Japan');
    expect(countries).toContain('Germany');
    expect(countries).toContain('Brazil');
    expect(countries).toContain('Australia');

    expect(getCanonicalCountryName('USA')).toBe('United States');
    expect(getCanonicalCountryName('uk', 'GB')).toBe('United Kingdom');
    expect(getCountryCode('Japan')).toBe('JP');
    expect(getCountryCode('India')).toBe('IN');

    const indiaStates = getStatesForCountry('India');
    expect(indiaStates).toContain('Gujarat');
    expect(indiaStates).toContain('Maharashtra');
    expect(indiaStates.length).toBeGreaterThanOrEqual(35);

    const usStates = getStatesForCountry('USA');
    expect(usStates).toContain('California');
    expect(usStates.length).toBeGreaterThanOrEqual(50);

    const gujaratCities = getCitiesForState('India', 'Gujarat');
    expect(gujaratCities.length).toBeGreaterThanOrEqual(300);
    expect(gujaratCities).toContain('Ahmedabad');
    expect(gujaratCities).toContain('Surat');
    expect(gujaratCities).toContain('Rajkot');
    expect(gujaratCities).toContain('Vadodara');

    const californiaCities = getCitiesForState('United States', 'California');
    expect(californiaCities.length).toBeGreaterThanOrEqual(500);
    expect(californiaCities).toContain('Los Angeles');
    expect(californiaCities).toContain('San Francisco');

    expect(resolveStateNameInCountry('Japan', 'Tokyo')).toBe('Tokyo');
    expect(resolveStateNameInCountry('United Arab Emirates', 'Abu Dhabi')).toBe(
      'Abu Dhabi Emirate',
    );
  });

  test('fetchStationsForState preserves multiple monitoring areas per city and excludes neighboring states', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        country: 'India',
        state: 'Gujarat',
        nearbyFallback: false,
        stations: [
          {
            stationId: '8192',
            name: 'Maninagar, Ahmedabad',
            rawName: 'Maninagar, Ahmedabad, India',
            aqi: 184,
          },
          {
            stationId: '13750',
            name: 'Chandkheda, Ahmedabad',
            rawName: 'Chandkheda, Ahmedabad, India',
            aqi: 118,
          },
          {
            stationId: '13748',
            name: 'Rakhial, Ahmedabad',
            rawName: 'Rakhial, Ahmedabad, India',
            aqi: 146,
          },
          {
            stationId: '11314',
            name: 'Ashok Nagar, Udaipur',
            rawName: 'Ashok Nagar, Udaipur, Rajasthan, India',
            aqi: 160,
          },
        ],
        cities: ['Ahmedabad', 'Rajkot', 'Surat', 'Vadodara'],
      }),
    } as unknown as Response);

    const result = await fetchStationsForState('India', 'Gujarat');
    expect(result.nearbyFallback).toBe(false);
    expect(result.stations.map(s => s.name)).toEqual([
      'Maninagar, Ahmedabad',
      'Chandkheda, Ahmedabad',
      'Rakhial, Ahmedabad',
    ]);
    expect(result.cities).toEqual(['Ahmedabad', 'Rajkot', 'Surat', 'Vadodara']);
    expect(result.stations[0].stationId).toBe('8192');
    expect(result.stations[2].stationId).toBe('13748');

    global.fetch = originalFetch;
  });

  test('fetchAqiForCoordinates preserves caller city variable and attaches stationId/stationName', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        aqi: 146,
        stationId: '13748',
        stationName: 'Rakhial, Ahmedabad, India',
        nearestAreaDistanceKm: 1.5,
      }),
    } as unknown as Response);

    const reading = await fetchAqiForCoordinates(
      {latitude: 23.025, longitude: 72.637},
      {country: 'India', state: 'Gujarat', city: 'Ahmedabad'},
    );

    expect(reading.city).toBe('Ahmedabad');
    expect(reading.stationId).toBe('13748');
    expect(reading.stationName).toBe('Rakhial, Ahmedabad, India');
    expect(reading.location?.city).toBe('Ahmedabad');
    expect(reading.location?.stationId).toBe('13748');

    global.fetch = originalFetch;
  });

  test('reverseGeocodeCoordinates and fetchAqiForCoordinates produce clear English district and nearest notices across 3-tier hierarchy', async () => {
    const originalFetch = global.fetch;
    const calledUrls: string[] = [];

    global.fetch = jest.fn(async (input: string) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('bigdatacloud.net')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            countryName: 'India',
            countryCode: 'IN',
            principalSubdivision: 'Gujarat',
            principalSubdivisionCode: 'IN-GJ',
            city: 'Kadi',
            locality: 'Kadi',
            localityInfo: {
              administrative: [
                {name: 'India', order: 5},
                {name: 'Gujarat', order: 8},
                {name: 'Mehsana district', order: 9},
                {name: 'Kadi', order: 10},
                {name: 'Kadi Taluka', order: 11},
              ],
            },
          }),
        } as unknown as Response;
      }
      if (url.includes('stationId=13750')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            aqi: 119,
            stationId: '13750',
            stationName: 'Chandkheda, Ahmedabad, India',
          }),
        } as unknown as Response;
      }
      if (url.includes('localArea=Vastral')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'ok',
            aqi: 54,
            stationId: '13748',
            stationName: 'Rakhial, Ahmedabad, India',
            matchScope: 'district',
            matchedDistrict: 'Ahmedabad',
            nearestAreaDistanceKm: 3.7,
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          aqi: 119,
          stationId: '13750',
          stationName: 'Chandkheda, Ahmedabad, India',
          matchScope: 'nearest',
          nearestAreaDistanceKm: 32.5,
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const resolved = await reverseGeocodeCoordinates({
      latitude: 23.2991,
      longitude: 72.3336,
    });
    expect(resolved.city).toBe('Kadi');
    expect(resolved.state).toBe('Gujarat');
    expect(resolved.country).toBe('India');
    expect(resolved.localArea).toBe('Kadi');
    expect(resolved.parentCity).toBe('Mehsana');

    // Tier 3 (Nearest): neither Kadi nor Mehsana has data -> nearest station with English notice
    const kadiReading = await fetchAqiForCoordinates(
      {latitude: 23.2991, longitude: 72.3336},
      resolved,
    );
    expect(kadiReading.matchScope).toBe('nearest');
    expect(kadiReading.sourceNotice).toBe(
      'AQI is unavailable for Kadi and your district (Mehsana). Showing the nearest available AQI station: Chandkheda, Ahmedabad (32.5 km away).',
    );
    expect(kadiReading.location?.aqiMatchScope).toBe('nearest');
    expect(kadiReading.location?.aqiMatchNotice).toBe(kadiReading.sourceNotice);

    const proxyCall = calledUrls.find(u => u.includes('localArea=Kadi'));
    expect(proxyCall).toContain('parentCity=Mehsana');

    // Tier 2 (District): area missing -> parent district Ahmedabad with English notice
    const vastralReading = await fetchAqiForCoordinates(
      {latitude: 23.005, longitude: 72.66},
      {
        country: 'India',
        state: 'Gujarat',
        city: 'Vastral',
        localArea: 'Vastral',
        parentCity: 'Ahmedabad',
      },
    );
    expect(vastralReading.matchScope).toBe('district');
    expect(vastralReading.sourceNotice).toBe(
      'AQI for Vastral is unavailable. Showing air quality from your city/district (Ahmedabad).',
    );

    // Caretaker sync using persisted LocationData reproduces the same English notice
    const caretakerSyncedReading = await fetchAqiForLocation(
      kadiReading.location!,
      {allowParentCityFallback: true},
    );
    expect(caretakerSyncedReading.sourceNotice).toBe(kadiReading.sourceNotice);

    // Verify AqiAdvisoryCard renders the English fallback notice cleanly
    let cardTree!: ReactTestRenderer;
    await act(async () => {
      cardTree = create(
        <AqiAdvisoryCard
          reading={{
            ...kadiReading,
            advisory: getAqiAdvisory(119),
          }}
        />,
      );
    });
    const noticeNode = cardTree.root.findByProps({
      testID: 'aqi-source-notice',
    });
    const noticeText = noticeNode.findByType(Text);
    expect(noticeText.props.children).toContain(
      'Showing the nearest available AQI station: Chandkheda, Ahmedabad (32.5 km away).',
    );
    await act(async () => {
      cardTree.unmount();
    });

    global.fetch = originalFetch;
  });

  test('LocationSelector filters world countries and selects area-wise station with stationId', async () => {
    jest.useFakeTimers();
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        country: 'India',
        state: 'Gujarat',
        nearbyFallback: false,
        stations: [
          {
            stationId: '8192',
            name: 'Maninagar, Ahmedabad',
            rawName: 'Maninagar, Ahmedabad, India',
            aqi: 184,
          },
          {
            stationId: '13750',
            name: 'Chandkheda, Ahmedabad',
            rawName: 'Chandkheda, Ahmedabad, India',
            aqi: 118,
          },
        ],
        cities: ['Ahmedabad', 'Rajkot', 'Surat'],
      }),
    } as unknown as Response);

    const onChange = jest.fn();
    let tree!: ReactTestRenderer;
    try {
      await act(async () => {
        tree = create(
          <LocationSelector
            value={{country: 'India', state: 'Gujarat', city: ''}}
            onChange={onChange}
          />,
        );
      });

      await act(async () => {
        const cityPicker = tree.root.findByProps({
          testID: 'location-picker-city',
        });
        cityPicker.props.onPress();
        jest.advanceTimersByTime(400);
      });

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const chandkhedaText = tree.root
        .findAllByType(Text)
        .find(node => node.props.children === 'Chandkheda, Ahmedabad');
      expect(chandkhedaText).toBeTruthy();

      // Search filters the 300+ Gujarat cities to reveal Surat immediately
      await act(async () => {
        const searchInput = tree.root.findByProps({
          testID: 'location-search-input',
        });
        searchInput.props.onChangeText('Surat');
      });

      const suratText = tree.root
        .findAllByType(Text)
        .find(node => node.props.children === 'Surat');
      expect(suratText).toBeTruthy();

      await act(async () => {
        const searchInput = tree.root.findByProps({
          testID: 'location-search-input',
        });
        searchInput.props.onChangeText('');
      });

      const chandkhedaAfterClear = tree.root
        .findAllByType(Text)
        .find(node => node.props.children === 'Chandkheda, Ahmedabad');
      expect(chandkhedaAfterClear).toBeTruthy();

      await act(async () => {
        let current = chandkhedaAfterClear;
        while (current && !current.props.onPress) {
          current = current.parent ?? undefined;
        }
        current?.props.onPress();
        jest.advanceTimersByTime(400);
      });

      expect(onChange).toHaveBeenCalledWith({
        country: 'India',
        state: 'Gujarat',
        city: 'Chandkheda, Ahmedabad',
        countryCode: 'IN',
        stationId: '13750',
      });

      await act(async () => {
        tree.unmount();
        jest.advanceTimersByTime(400);
      });
    } finally {
      global.fetch = originalFetch;
      jest.useRealTimers();
    }
  });
});
