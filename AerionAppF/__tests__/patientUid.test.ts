import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../src/config/firebaseConfig', () => ({
  FIREBASE_CONFIG: {
    apiKey: 'YOUR_API_KEY',
    authDomain: 'YOUR_PROJECT.firebaseapp.com',
    projectId: 'YOUR_PROJECT',
    storageBucket: 'YOUR_PROJECT.appspot.com',
    messagingSenderId: '000000',
    appId: '1:000000:web:000000',
  },
  isFirebaseConfigured: () => false,
  isGoogleSignInConfigured: () => false,
}));

import {
  DEMO_SEED_CREDENTIALS,
  generateUniquePatientUid,
  getPatientProfile,
  loginCaretaker,
  loginPatient,
  registerPatient,
} from '../src/services/firebase';
import {
  generateRandomLinkCode,
  generateRandomPatientUid,
  isValidLinkCode,
  isValidPatientUid,
} from '../src/utils/validation';

describe('Unique 6-digit patient ID generation', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test('generateRandomPatientUid always returns a 6-digit numeric string (100000-999999)', () => {
    for (let i = 0; i < 50; i += 1) {
      const uid = generateRandomPatientUid();
      expect(isValidPatientUid(uid)).toBe(true);
      expect(uid).toMatch(/^[1-9]\d{5}$/);
    }
  });

  test('assigns distinct 6-digit patientUid to each newly registered patient without altering caretaker 9-char linkCode', async () => {
    const first = await registerPatient({
      fullName: 'First Patient',
      phone: '+91 9811100011',
      email: 'first@example.com',
      dob: '1994-01-10',
      password: 'password123',
      caretakers: [
        {
          id: 'ct_a',
          fullName: 'Caretaker One',
          phone: '+91 9811100012',
          email: 'ct1@example.com',
        },
      ],
    });

    await new Promise(resolve => setTimeout(resolve, 10));

    const second = await registerPatient({
      fullName: 'Second Patient',
      phone: '+91 9811100021',
      email: 'second@example.com',
      dob: '1996-05-20',
      password: 'password123',
      caretakers: [
        {
          id: 'ct_b',
          fullName: 'Caretaker Two',
          phone: '+91 9811100022',
          email: 'ct2@example.com',
        },
      ],
    });

    expect(isValidPatientUid(first.patient.patientUid ?? '')).toBe(true);
    expect(isValidPatientUid(second.patient.patientUid ?? '')).toBe(true);
    expect(first.session.patientUid).toBe(first.patient.patientUid);
    expect(second.session.patientUid).toBe(second.patient.patientUid);
    expect(first.patient.patientUid).not.toBe(second.patient.patientUid);
    expect(first.patient.patientUid).not.toBe(DEMO_SEED_CREDENTIALS.patientUid);
    expect(second.patient.patientUid).not.toBe(DEMO_SEED_CREDENTIALS.patientUid);

    // Caretaker 9-char linkCode system remains intact and distinct
    const ctCode1 = first.patient.caretakers[0]?.linkCode ?? '';
    const ctCode2 = second.patient.caretakers[0]?.linkCode ?? '';
    expect(ctCode1).toHaveLength(9);
    expect(ctCode2).toHaveLength(9);
    expect(isValidLinkCode(ctCode1)).toBe(true);
    expect(isValidLinkCode(ctCode2)).toBe(true);
    expect(ctCode1).not.toBe(first.patient.patientUid);
    expect(ctCode2).not.toBe(second.patient.patientUid);

    const ctLogin = await loginCaretaker({
      phone: '+91 9811100012',
      email: 'ct1@example.com',
      linkCode: ctCode1,
    });
    expect(ctLogin.session.role).toBe('caretaker');
    expect(ctLogin.session.linkCode).toBe(ctCode1);

    // Link code generator still produces 9-char codes
    expect(generateRandomLinkCode()).toHaveLength(9);
  });

  test('generateUniquePatientUid retries on collision with an existing patient ID', async () => {
    const mathRandomSpy = jest
      .spyOn(Math, 'random')
      .mockReturnValueOnce((123456 - 100000) / 900000) // collides with seeded DEMO_PATIENT_UID "123456"
      .mockReturnValueOnce((654321 - 100000) / 900000);

    // Disable webCrypto briefly so Math.random spy drives deterministic collision test
    const originalCrypto = (globalThis as {crypto?: unknown}).crypto;
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
    });

    try {
      const uid = await generateUniquePatientUid();
      expect(uid).toBe('654321');
      expect(uid).not.toBe(DEMO_SEED_CREDENTIALS.patientUid);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        value: originalCrypto,
        configurable: true,
      });
      mathRandomSpy.mockRestore();
    }
  });

  test('loginPatient silently backfills a missing patientUid and preserves an existing valid one', async () => {
    // Seed a legacy patient without patientUid
    const legacy = {
      authUid: 'demo_legacy_1',
      fullName: 'Legacy User',
      firstName: 'Legacy',
      middleName: '',
      lastName: 'User',
      phone: '+91 9899900011',
      phoneNormalized: '919899900011',
      email: 'legacy@example.com',
      dob: '1990-02-02',
      bloodGroup: 'A+',
      triggers: [],
      otherTrigger: '',
      location: {country: 'India', state: 'Gujarat', city: 'Ahmedabad'},
      isResidencySameAsCurrent: true,
      caretakers: [],
      caregiverLinkCodes: [],
      medications: [],
      onboardingCompleted: true,
      updatedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(
      '@aerion/demo_patients_v1',
      JSON.stringify({[legacy.authUid]: legacy}),
    );
    await AsyncStorage.setItem(
      '@aerion/demo_passwords_v1',
      JSON.stringify({'legacy@example.com': 'secret123'}),
    );

    const firstLogin = await loginPatient({
      email: 'legacy@example.com',
      phone: '+91 9899900011',
      password: 'secret123',
    });
    const assignedUid = firstLogin.patient.patientUid ?? '';
    expect(isValidPatientUid(assignedUid)).toBe(true);
    expect(firstLogin.session.patientUid).toBe(assignedUid);

    const persisted = await getPatientProfile(legacy.authUid);
    expect(persisted?.patientUid).toBe(assignedUid);

    const secondLogin = await loginPatient({
      email: 'legacy@example.com',
      phone: '+91 9899900011',
      password: 'secret123',
    });
    expect(secondLogin.patient.patientUid).toBe(assignedUid);
  });
});
