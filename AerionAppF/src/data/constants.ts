import type {LocationData} from '../types/models';

export const BLOOD_GROUPS: readonly string[] = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
];

export const RESPIRATORY_TRIGGERS: readonly string[] = [
  'Dust',
  'Pollen',
  'Smoke',
  'Air pollution',
  'Pet dander',
  'Mold',
  'Cold air',
  'Exercise',
  'Respiratory infections',
  'Other',
];

export const MEDICATION_DOSAGE_TYPES: readonly string[] = [
  'Rescue Inhaler',
  'Controller Inhaler',
  'Nebulizer',
  'Oral Tablet',
  'Nasal Spray',
  'Other',
];

export const DEMO_DEFAULT_LOCATION: LocationData = {
  country: 'India',
  state: 'Gujarat',
  city: 'Ahmedabad',
};

export const DEMO_PATIENT_UID = '123456';

export const CREATOR_PROFILES = [
  {
    name: 'Nevil Patel',
    role: 'Co-Creator & Engineering',
    linkedinUrl: 'https://www.linkedin.com/in/nevil-patel',
    githubUrl: 'https://github.com/nevilpatel',
  },
  {
    name: 'Milin Shah',
    role: 'Co-Creator & Engineering',
    linkedinUrl: 'https://www.linkedin.com/in/milin-shah',
    githubUrl: 'https://github.com/milinshah',
  },
] as const;

export const MIN_CARETAKERS = 0;
export const MAX_CARETAKERS = 4;
