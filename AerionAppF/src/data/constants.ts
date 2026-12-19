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

export interface CreatorProfile {
  name: string;
  role: string;
  linkedinUrl: string;
  linkedinDisplay: string;
  githubUrl: string;
  githubDisplay: string;
}

export const CREATOR_PROFILES: readonly CreatorProfile[] = [
  {
    name: 'Nevil Patel',
    role: 'Co-Creator & Engineering',
    linkedinUrl: 'https://www.linkedin.com/in/nevilpatel90',
    linkedinDisplay: 'www.linkedin.com/in/nevilpatel90',
    githubUrl: 'https://github.com/NevilPatel-31',
    githubDisplay: 'https://github.com/NevilPatel-31',
  },
  {
    name: 'Milin Shah',
    role: 'Co-Creator & Engineering',
    linkedinUrl: 'https://www.linkedin.com/in/milin-shahh',
    linkedinDisplay: 'https://www.linkedin.com/in/milin-shahh',
    githubUrl: 'https://github.com/milins369',
    githubDisplay: 'https://github.com/milins369',
  },
];

export const MIN_CARETAKERS = 0;
export const MAX_CARETAKERS = 4;
