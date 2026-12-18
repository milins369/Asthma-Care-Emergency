import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEMO_SEED_CREDENTIALS,
  completePatientOnboarding,
  getPatientProfile,
  loginCaretaker,
  loginPatient,
  registerPatient,
  resetPasswordWithDobVerification,
  saveCaretakers,
  saveMedications,
  updateCaretakerOwnName,
  verifyForgotPasswordWithDob,
} from '../src/services/firebase';

import {isValidLinkCode} from '../src/utils/validation';
describe('Firebase Patient & Caretaker service flows (Demo Persistence)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test('authenticates seeded demo patient and registered caretaker', async () => {
    const patientRes = await loginPatient({
      email: DEMO_SEED_CREDENTIALS.email,
      phone: DEMO_SEED_CREDENTIALS.phone,
      password: DEMO_SEED_CREDENTIALS.password,
    });
    expect(patientRes.patient.caretakers[0]?.linkCode).toBe(
      DEMO_SEED_CREDENTIALS.caretakerLinkCode,
    );
    expect(patientRes.patient.location.city).toBe('Ahmedabad');

    // Requires phone + email + password match
    await expect(
      loginPatient({
        email: DEMO_SEED_CREDENTIALS.email,
        phone: '+91 9000000000',
        password: DEMO_SEED_CREDENTIALS.password,
      }),
    ).rejects.toThrow(/Phone number does not match/i);

    // Caretaker login works with phone + email + Patient Link Code even if name differs
    const ctRes = await loginCaretaker({
      firstName: 'Different',
      lastName: 'Name',
      phone: DEMO_SEED_CREDENTIALS.caretakerPhone,
      email: DEMO_SEED_CREDENTIALS.caretakerEmail,
      linkCode: DEMO_SEED_CREDENTIALS.caretakerLinkCode,
    });
    expect(ctRes.session.role).toBe('caretaker');
    expect(ctRes.session.linkCode).toBe(
      DEMO_SEED_CREDENTIALS.caretakerLinkCode,
    );
  });

  test('rejects invalid caretaker credentials for valid Patient Link Code', async () => {
    await expect(
      loginCaretaker({
        phone: '9999999999',
        email: 'wrong@example.com',
        linkCode: DEMO_SEED_CREDENTIALS.caretakerLinkCode,
      }),
    ).rejects.toThrow(/does not match|Invalid Patient Link Code/i);
  });

  test('registers patient with optional 0 caretakers or unique per-caretaker link codes', async () => {
    const zeroCaregiverRes = await registerPatient({
      fullName: 'Asha Patel',
      phone: '+91 9822233344',
      email: 'asha@example.com',
      dob: '1992-07-11',
      password: 'password123',
      caretakers: [],
    });
    expect(zeroCaregiverRes.patient.caretakers).toHaveLength(0);

    const {patient} = await registerPatient({
      fullName: 'Neha Sharma',
      phone: '+91 9811122233',
      email: 'neha@example.com',
      dob: '1995-03-20',
      password: 'password123',
      caretakers: [
        {
          id: 'ct1',
          fullName: 'Karan Sharma',
          phone: '+91 9811100001',
          email: 'karan@example.com',
        },
      ],
    });

    expect(isValidLinkCode(patient.caretakers[0]?.linkCode ?? '')).toBe(true);
    expect(patient.firstName).toBe('Neha');
    expect(patient.onboardingCompleted).toBe(false);

    const onboarded = await completePatientOnboarding(patient.authUid, {
      bloodGroup: 'AB+',
      triggers: ['Dust', 'Other'],
      otherTrigger: 'Strong incense',
      location: {country: 'India', state: 'Gujarat', city: 'Surat'},
      isResidencySameAsCurrent: true,
    });
    expect(onboarded.onboardingCompleted).toBe(true);
    expect(onboarded.bloodGroup).toBe('AB+');
    expect(onboarded.otherTrigger).toBe('Strong incense');
    expect(onboarded.location.city).toBe('Surat');

    // Caretaker updates ONLY their own name
    const renamed = await updateCaretakerOwnName(
      patient.authUid,
      'ct1',
      'Karan V. Sharma',
    );
    expect(renamed.caretaker.fullName).toBe('Karan V. Sharma');
    expect(renamed.caretaker.phone).toBe('+91 9811100001');
    expect(renamed.caretaker.email).toBe('karan@example.com');

    // Enforce max 4 caretakers
    await expect(
      saveCaretakers(patient.authUid, [
        {id: '1', fullName: 'C1', phone: '9800000001', email: 'c1@a.com'},
        {id: '2', fullName: 'C2', phone: '9800000002', email: 'c2@a.com'},
        {id: '3', fullName: 'C3', phone: '9800000003', email: 'c3@a.com'},
        {id: '4', fullName: 'C4', phone: '9800000004', email: 'c4@a.com'},
        {id: '5', fullName: 'C5', phone: '9800000005', email: 'c5@a.com'},
      ]),
    ).rejects.toThrow();

    // Forgot password verifies Email + Phone + exact DOB against database
    await expect(
      verifyForgotPasswordWithDob({
        email: 'neha@example.com',
        phone: '+91 9811122233',
        dob: '1995-03-21',
      }),
    ).rejects.toThrow(/does not match/i);

    const {resetToken} = await verifyForgotPasswordWithDob({
      email: 'neha@example.com',
      phone: '+91 9811122233',
      dob: '1995-03-20',
    });
    await resetPasswordWithDobVerification({
      email: 'neha@example.com',
      phone: '+91 9811122233',
      dob: '1995-03-20',
      newPassword: 'newPassword123',
      resetToken,
    });
    const reLogin = await loginPatient({
      email: 'neha@example.com',
      phone: '+91 9811122233',
      password: 'newPassword123',
    });
    expect(reLogin.patient.authUid).toBe(patient.authUid);

    await saveMedications(patient.authUid, [
      {
        id: 'm1',
        name: 'Budesonide Inhaler',
        dosageType: 'Controller Inhaler',
        time: '21:00',
        isEnabled: true,
      },
    ]);

    const fetched = await getPatientProfile(patient.authUid);
    expect(fetched?.bloodGroup).toBe('AB+');
    expect(fetched?.medications).toHaveLength(1);
    expect(fetched?.medications[0].name).toBe('Budesonide Inhaler');
  });
});
