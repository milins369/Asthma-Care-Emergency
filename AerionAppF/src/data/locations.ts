export interface LocationCatalog {
  [country: string]: {
    [state: string]: string[];
  };
}

export const LOCATION_CATALOG: LocationCatalog = {
  India: {
    Gujarat: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar'],
    Maharashtra: ['Mumbai', 'Pune', 'Nagpur', 'Nashik'],
    Delhi: ['New Delhi', 'Dwarka', 'Rohini'],
    Karnataka: ['Bengaluru', 'Mysuru', 'Mangaluru'],
    TamilNadu: ['Chennai', 'Coimbatore', 'Madurai'],
    Telangana: ['Hyderabad', 'Warangal'],
    Rajasthan: ['Jaipur', 'Udaipur', 'Jodhpur'],
    WestBengal: ['Kolkata', 'Siliguri'],
  },
  'United States': {
    California: ['San Francisco', 'Los Angeles', 'San Diego', 'San Jose'],
    'New York': ['New York City', 'Buffalo', 'Albany'],
    Texas: ['Austin', 'Houston', 'Dallas'],
    Washington: ['Seattle', 'Bellevue'],
    Illinois: ['Chicago', 'Evanston'],
  },
  'United Kingdom': {
    England: ['London', 'Manchester', 'Birmingham', 'Bristol'],
    Scotland: ['Edinburgh', 'Glasgow'],
  },
  Canada: {
    Ontario: ['Toronto', 'Ottawa', 'Waterloo'],
    'British Columbia': ['Vancouver', 'Victoria'],
  },
  'United Arab Emirates': {
    Dubai: ['Dubai'],
    'Abu Dhabi': ['Abu Dhabi'],
  },
  Singapore: {
    Singapore: ['Singapore'],
  },
};

export function getCountries(): string[] {
  return Object.keys(LOCATION_CATALOG);
}

export function getStatesForCountry(country: string): string[] {
  const countryMap = LOCATION_CATALOG[country];
  return countryMap ? Object.keys(countryMap) : [];
}

export function getCitiesForState(country: string, state: string): string[] {
  const countryMap = LOCATION_CATALOG[country];
  if (!countryMap) {
    return [];
  }
  return countryMap[state] ?? [];
}
