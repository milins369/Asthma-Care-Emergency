import AsyncStorage from '@react-native-async-storage/async-storage';
import {getApp, getApps, initializeApp, type FirebaseApp} from 'firebase/app';
import * as firebaseAuth from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import {NativeModules, TurboModuleRegistry} from 'react-native';
import {
  FIREBASE_CONFIG,
  isFirebaseConfigured,
  isGoogleSignInConfigured,
} from '../config/firebaseConfig';
import {
  DEMO_DEFAULT_LOCATION,
  DEMO_PATIENT_UID,
  MAX_CARETAKERS,
  MIN_CARETAKERS,
} from '../data/constants';
import type {
  AuthSession,
  Caretaker,
  LocationData,
  MedicationItem,
  PatientProfile,
} from '../types/models';
import {
  buildFullName,
  extractFirstName,
  generateRandomLinkCode,
  generateRandomPatientUid,
  isValidLinkCode,
  isValidPatientUid,
  normalizeDobToIso,
  normalizePhone,
  resolveStructuredName,
  splitFullName,
  validateCaretakersList,
} from '../utils/validation';
import {
  caretakerLoginOnServer,
  checkLinkCodeAvailableOnServer,
  checkPhoneAvailableOnServer,
  resetForgottenPasswordOnServer,
  updateAuthEmailOnServer,
  verifyForgotPasswordIdentityOnServer,
} from './otpAuthService';

const STORAGE_DEMO_PATIENTS_KEY = '@aerion/demo_patients_v1';
const STORAGE_DEMO_PASSWORDS_KEY = '@aerion/demo_passwords_v1';
const STORAGE_ACTIVE_SESSION_KEY = '@aerion/active_session_v1';

export const DEMO_SEED_CREDENTIALS = {
  email: 'aarav@aerion.app',
  phone: '+91 9876543210',
  password: 'Aerion123',
  patientUid: DEMO_PATIENT_UID,
  caretakerLinkCode: 'K7@mP2#x9',
  caretakerName: 'Riya Mehta',
  caretakerPhone: '+91 9825012345',
  caretakerEmail: 'riya@aerion.app',
} as const;

export function createDemoSeedPatient(): PatientProfile {
  return {
    authUid: 'demo_patient_123456',
    patientUid: DEMO_PATIENT_UID,
    fullName: 'Aarav Mehta',
    firstName: 'Aarav',
    middleName: '',
    lastName: 'Mehta',
    phone: '+91 9876543210',
    phoneNormalized: '919876543210',
    email: 'aarav@aerion.app',
    dob: '1998-06-14',
    bloodGroup: 'O+',
    triggers: ['Dust', 'Air pollution', 'Pollen'],
    otherTrigger: '',
    location: {...DEMO_DEFAULT_LOCATION},
    isResidencySameAsCurrent: true,
    caretakers: [
      {
        id: 'ct_demo_1',
        fullName: 'Riya Mehta',
        firstName: 'Riya',
        middleName: '',
        lastName: 'Mehta',
        phone: '+91 9825012345',
        email: 'riya@aerion.app',
        linkCode: DEMO_SEED_CREDENTIALS.caretakerLinkCode,
      },
    ],
    caregiverLinkCodes: [DEMO_SEED_CREDENTIALS.caretakerLinkCode],
    medications: [
      {
        id: 'med_demo_1',
        name: 'Albuterol Rescue Inhaler',
        dosageType: 'Rescue Inhaler',
        time: '08:00',
        isEnabled: true,
      },
    ],
    onboardingCompleted: true,
    updatedAt: new Date().toISOString(),
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: firebaseAuth.Auth | null = null;
let cachedDb: Firestore | null = null;

type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');
let googleSignInConfigured = false;
let googleSignInLoaded = false;
let cachedGoogleSignIn: GoogleSignInModule | null = null;

function isNativeGoogleSignInLinked(): boolean {
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return true;
  }
  try {
    const turboProxy = (globalThis as {__turboModuleProxy?: unknown})
      .__turboModuleProxy;
    if (turboProxy != null) {
      return Boolean(
        TurboModuleRegistry.get('RNGoogleSignin') ??
          NativeModules?.RNGoogleSignin,
      );
    }
    return Boolean(NativeModules?.RNGoogleSignin);
  } catch {
    return false;
  }
}

function getGoogleSignInModule(): GoogleSignInModule | null {
  if (!isNativeGoogleSignInLinked()) {
    return null;
  }
  if (!googleSignInLoaded) {
    googleSignInLoaded = true;
    try {
      cachedGoogleSignIn =
        require('@react-native-google-signin/google-signin') as GoogleSignInModule;
    } catch {
      cachedGoogleSignIn = null;
    }
  }
  if (
    cachedGoogleSignIn &&
    !googleSignInConfigured &&
    isGoogleSignInConfigured()
  ) {
    googleSignInConfigured = true;
    try {
      cachedGoogleSignIn.GoogleSignin.configure({
        webClientId: FIREBASE_CONFIG.googleWebClientId?.trim(),
      });
    } catch {
      // No-op in mocked environments
    }
  }
  return cachedGoogleSignIn;
}

async function assertPhoneAvailableInFirestore(
  db: Firestore,
  phoneDigits: string,
  excludeAuthUid?: string,
): Promise<void> {
  if (!phoneDigits) {
    throw new Error('Please enter a valid phone number.');
  }
  const indexSnap = await getDoc(doc(db, 'patientPhones', phoneDigits));
  if (indexSnap.exists()) {
    const ownerUid = (indexSnap.data() as {authUid?: string})?.authUid;
    if (!excludeAuthUid || ownerUid !== excludeAuthUid) {
      throw new Error(
        'An account with this phone number already exists.',
      );
    }
  }

  const dupQuery = query(
    collection(db, 'patients'),
    where('phoneNormalized', '==', phoneDigits),
  );
  const dupSnap = await getDocs(dupQuery);
  const conflict = dupSnap.docs.find(d => d.id !== excludeAuthUid);
  if (conflict) {
    throw new Error('An account with this phone number already exists.');
  }
}

function ensureFirebaseInitialized(): {
  app: FirebaseApp;
  auth: firebaseAuth.Auth;
  db: Firestore;
} | null {
  if (!isFirebaseConfigured()) {
    return null;
  }

  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
  }

  if (!cachedAuth) {
    try {
      const maybeGetPersistence = (
        firebaseAuth as unknown as {
          getReactNativePersistence?: (
            storage: typeof AsyncStorage,
          ) => firebaseAuth.Persistence;
        }
      ).getReactNativePersistence;

      if (typeof maybeGetPersistence === 'function') {
        cachedAuth = firebaseAuth.initializeAuth(cachedApp, {
          persistence: maybeGetPersistence(AsyncStorage),
        });
      } else {
        cachedAuth = firebaseAuth.getAuth(cachedApp);
      }
    } catch {
      cachedAuth = firebaseAuth.getAuth(cachedApp);
    }
  }

  if (!cachedDb) {
    try {
      cachedDb = initializeFirestore(cachedApp, {
        experimentalForceLongPolling: true,
      });
    } catch {
      cachedDb = getFirestore(cachedApp);
    }
  }

  return {app: cachedApp, auth: cachedAuth, db: cachedDb};
}

function mapFirebaseError(error: unknown): Error {
  const code = (error as {code?: string})?.code ?? '';
  const message = (error as {message?: string})?.message ?? '';

  switch (code) {
    case 'auth/email-already-in-use':
      return new Error('An account with this email already exists.');
    case 'auth/invalid-email':
      return new Error('Please enter a valid email address.');
    case 'auth/weak-password':
      return new Error('Password must be at least 6 characters.');
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return new Error('Invalid email or password. Please check your details.');
    case 'auth/too-many-requests':
      return new Error('Too many login attempts. Please try again shortly.');
    case 'auth/network-request-failed':
      return new Error(
        'Network error reaching Firebase. Please verify your internet connection.',
      );
    case 'permission-denied':
      return new Error(
        'Firestore permission denied. Verify security rules for patients collection.',
      );
    default:
      return error instanceof Error
        ? error
        : new Error(message || 'An unexpected error occurred.');
  }
}

// --- Local Demo Store Helpers ---

async function readDemoPatients(): Promise<Record<string, PatientProfile>> {
  const raw = await AsyncStorage.getItem(STORAGE_DEMO_PATIENTS_KEY);
  if (!raw) {
    const seed = createDemoSeedPatient();
    const initialMap: Record<string, PatientProfile> = {
      [seed.authUid]: seed,
    };
    await AsyncStorage.setItem(
      STORAGE_DEMO_PATIENTS_KEY,
      JSON.stringify(initialMap),
    );
    await AsyncStorage.setItem(
      STORAGE_DEMO_PASSWORDS_KEY,
      JSON.stringify({[seed.email.toLowerCase()]: DEMO_SEED_CREDENTIALS.password}),
    );
    return initialMap;
  }
  return JSON.parse(raw) as Record<string, PatientProfile>;
}

async function writeDemoPatients(
  map: Record<string, PatientProfile>,
): Promise<void> {
  await AsyncStorage.setItem(STORAGE_DEMO_PATIENTS_KEY, JSON.stringify(map));
}

async function readDemoPasswords(): Promise<Record<string, string>> {
  const raw = await AsyncStorage.getItem(STORAGE_DEMO_PASSWORDS_KEY);
  if (!raw) {
    return {[DEMO_SEED_CREDENTIALS.email]: DEMO_SEED_CREDENTIALS.password};
  }
  return JSON.parse(raw) as Record<string, string>;
}

async function writeDemoPasswords(map: Record<string, string>): Promise<void> {
  await AsyncStorage.setItem(STORAGE_DEMO_PASSWORDS_KEY, JSON.stringify(map));
}

export async function saveActiveSession(
  session: AuthSession | null,
): Promise<void> {
  if (!session) {
    await AsyncStorage.removeItem(STORAGE_ACTIVE_SESSION_KEY);
    return;
  }
  await AsyncStorage.setItem(
    STORAGE_ACTIVE_SESSION_KEY,
    JSON.stringify(session),
  );
}

export async function getActiveSession(): Promise<AuthSession | null> {
  const raw = await AsyncStorage.getItem(STORAGE_ACTIVE_SESSION_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

// --- Per-Patient Unique 6-Digit ID Generation (Internal, Not Shown in UI) ---

export async function generateUniquePatientUid(
  excludeAuthUid?: string,
): Promise<string> {
  const fb = ensureFirebaseInitialized();
  const maxAttempts = 25;

  for (let i = 0; i < maxAttempts; i += 1) {
    const candidate = generateRandomPatientUid();
    if (fb) {
      const q = query(
        collection(fb.db, 'patients'),
        where('patientUid', '==', candidate),
      );
      const snap = await getDocs(q);
      const hasConflict = snap.docs.some(d => d.id !== excludeAuthUid);
      if (!hasConflict) {
        return candidate;
      }
    } else {
      const patients = await readDemoPatients();
      const hasConflict = Object.values(patients).some(
        p => p.authUid !== excludeAuthUid && p.patientUid === candidate,
      );
      if (!hasConflict) {
        return candidate;
      }
    }
  }

  throw new Error('Could not generate a unique 6-digit patient ID.');
}

// --- Per-Caregiver Unique Random Link Code Generation ---

export async function generateUniqueCaretakerLinkCode(
  takenInBatch: Set<string>,
): Promise<string> {
  const fb = ensureFirebaseInitialized();
  const maxAttempts = 18;

  for (let i = 0; i < maxAttempts; i += 1) {
    const candidate = generateRandomLinkCode(9);
    if (takenInBatch.has(candidate)) {
      continue;
    }
    if (fb) {
      let isAvailableInDb = false;
      try {
        const q = query(
          collection(fb.db, 'patients'),
          where('caregiverLinkCodes', 'array-contains', candidate),
        );
        const snap = await getDocs(q);
        isAvailableInDb = snap.empty;
      } catch {
        isAvailableInDb = await checkLinkCodeAvailableOnServer(candidate).catch(
          () => false,
        );
      }
      if (isAvailableInDb) {
        takenInBatch.add(candidate);
        return candidate;
      }
    } else {
      const patients = await readDemoPatients();
      const exists = Object.values(patients).some(p =>
        (p.caretakers ?? []).some(c => c.linkCode === candidate),
      );
      if (!exists) {
        takenInBatch.add(candidate);
        return candidate;
      }
    }
  }

  const fallback = generateRandomLinkCode(11);
  takenInBatch.add(fallback);
  return fallback;
}

// --- Patient Registration & Authentication ---

export interface RegisterPatientInput {
  fullName?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  phone: string;
  email: string;
  dob: string;
  password: string;
  caretakers: Caretaker[];
}

function normalizeCaretakerListForStorage(caretakers: Caretaker[]): Caretaker[] {
  return caretakers.map(c => {
    const structured = resolveStructuredName(c);
    const fullName = buildFullName({
      firstName: structured.firstName,
      middleName: structured.middleName,
      lastName: structured.lastName,
      fullName: c.fullName,
    });
    const normalizedPhone = normalizePhone(c.phone);
    return {
      id: c.id,
      fullName,
      firstName: structured.firstName,
      middleName: structured.middleName,
      lastName: structured.lastName,
      phone: c.phone.trim(),
      ...(normalizedPhone ? {phoneNormalized: normalizedPhone} : {}),
      email: c.email.trim().toLowerCase(),
      ...(c.linkCode?.trim() ? {linkCode: c.linkCode.trim()} : {}),
    };
  });
}

async function prepareCaretakersWithLinkCodes(
  caretakers: Caretaker[],
): Promise<{caretakers: Caretaker[]; caregiverLinkCodes: string[]}> {
  const normalized = normalizeCaretakerListForStorage(caretakers);
  const taken = new Set<string>();
  for (const c of normalized) {
    if (c.linkCode && isValidLinkCode(c.linkCode)) {
      taken.add(c.linkCode);
    }
  }

  const prepared: Caretaker[] = [];
  for (const c of normalized) {
    const keepExisting = Boolean(c.linkCode && isValidLinkCode(c.linkCode));
    const linkCode = keepExisting
      ? c.linkCode!
      : await generateUniqueCaretakerLinkCode(taken);
    prepared.push({...c, linkCode});
  }

  return {
    caretakers: prepared,
    caregiverLinkCodes: prepared.map(c => c.linkCode!).filter(Boolean),
  };
}

function resolveInputPersonName(input: {
  fullName?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
}): {firstName: string; middleName: string; lastName: string; fullName: string} {
  if (input.firstName !== undefined || input.lastName !== undefined) {
    const firstName = (input.firstName ?? '').trim();
    const middleName = (input.middleName ?? '').trim();
    const lastName = (input.lastName ?? '').trim();
    return {
      firstName: firstName || extractFirstName(input.fullName ?? ''),
      middleName,
      lastName,
      fullName: buildFullName({
        firstName,
        middleName,
        lastName,
        fullName: input.fullName,
      }),
    };
  }
  const split = splitFullName(input.fullName ?? '');
  return {
    firstName: split.firstName,
    middleName: split.middleName,
    lastName: split.lastName,
    fullName: (input.fullName ?? '').trim(),
  };
}

export async function registerPatient(
  input: RegisterPatientInput,
): Promise<{patient: PatientProfile; session: AuthSession}> {
  const caretakerError = validateCaretakersList(input.caretakers);
  if (caretakerError) {
    throw new Error(caretakerError);
  }

  const trimmedEmail = input.email.trim().toLowerCase();
  const resolvedName = resolveInputPersonName(input);
  if (!resolvedName.firstName || !resolvedName.fullName) {
    throw new Error('First name is required.');
  }
  const phoneDigits = normalizePhone(input.phone);
  if (!phoneDigits) {
    throw new Error('Please enter a valid phone number.');
  }
  const normalizedDob = normalizeDobToIso(input.dob);
  const cleanedCaretakers = normalizeCaretakerListForStorage(input.caretakers);

  const fb = ensureFirebaseInitialized();

  if (fb) {
    try {
      const phoneAvailable = await checkPhoneAvailableOnServer(input.phone);
      if (!phoneAvailable) {
        throw new Error('An account with this phone number already exists.');
      }
    } catch (checkErr) {
      // If server check returns an explicit conflict, fail fast before creating Auth user;
      // if server check secret is unconfigured, Firestore check still enforces uniqueness below.
      if (
        checkErr instanceof Error &&
        checkErr.message.toLowerCase().includes('already exists')
      ) {
        throw checkErr;
      }
    }

    let createdUser: firebaseAuth.User | null = null;
    try {
      const cred = await firebaseAuth.createUserWithEmailAndPassword(
        fb.auth,
        trimmedEmail,
        input.password,
      );
      createdUser = cred.user;
      const authUid = cred.user.uid;

      await assertPhoneAvailableInFirestore(fb.db, phoneDigits, authUid);

      const {
        caretakers: linkedCaretakers,
        caregiverLinkCodes,
      } = await prepareCaretakersWithLinkCodes(cleanedCaretakers);
      const patientUid = await generateUniquePatientUid(authUid);

      const profile: PatientProfile = {
        authUid,
        patientUid,
        fullName: resolvedName.fullName,
        firstName: resolvedName.firstName,
        middleName: resolvedName.middleName,
        lastName: resolvedName.lastName,
        phone: input.phone.trim(),
        phoneNormalized: phoneDigits,
        email: trimmedEmail,
        dob: normalizedDob,
        bloodGroup: '',
        triggers: [],
        otherTrigger: '',
        location: {...DEMO_DEFAULT_LOCATION},
        isResidencySameAsCurrent: true,
        caretakers: linkedCaretakers,
        caregiverLinkCodes,
        medications: [],
        onboardingCompleted: false,
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(fb.db, 'patients', authUid), profile);
      await setDoc(doc(fb.db, 'patientPhones', phoneDigits), {authUid});

      const session: AuthSession = {
        role: 'patient',
        authUid,
        patientUid,
      };
      await saveActiveSession(session);
      return {patient: profile, session};
    } catch (error) {
      if (createdUser) {
        try {
          await createdUser.delete();
        } catch {
          // Best-effort rollback if duplicate phone failed after Auth creation
        }
      }
      throw mapFirebaseError(error);
    }
  }

  // Persistent Demo Mode
  const patients = await readDemoPatients();
  const existingEmail = Object.values(patients).some(
    p => p.email.toLowerCase() === trimmedEmail,
  );
  if (existingEmail) {
    throw new Error('An account with this email already exists.');
  }
  const existingPhone = Object.values(patients).some(
    p => normalizePhone(p.phone) === phoneDigits,
  );
  if (existingPhone) {
    throw new Error('An account with this phone number already exists.');
  }

  const authUid = `demo_${Date.now().toString(36)}`;
  const {
    caretakers: linkedCaretakers,
    caregiverLinkCodes,
  } = await prepareCaretakersWithLinkCodes(cleanedCaretakers);
  const patientUid = await generateUniquePatientUid(authUid);

  const profile: PatientProfile = {
    authUid,
    patientUid,
    fullName: resolvedName.fullName,
    firstName: resolvedName.firstName,
    middleName: resolvedName.middleName,
    lastName: resolvedName.lastName,
    phone: input.phone.trim(),
    phoneNormalized: phoneDigits,
    email: trimmedEmail,
    dob: normalizedDob,
    bloodGroup: '',
    triggers: [],
    otherTrigger: '',
    location: {...DEMO_DEFAULT_LOCATION},
    isResidencySameAsCurrent: true,
    caretakers: linkedCaretakers,
    caregiverLinkCodes,
    medications: [],
    onboardingCompleted: false,
    updatedAt: new Date().toISOString(),
  };

  patients[authUid] = profile;
  await writeDemoPatients(patients);

  const passwords = await readDemoPasswords();
  passwords[trimmedEmail] = input.password;
  await writeDemoPasswords(passwords);

  const session: AuthSession = {
    role: 'patient',
    authUid,
    patientUid,
  };
  await saveActiveSession(session);
  return {patient: profile, session};
}

export interface LoginPatientInput {
  email: string;
  phone: string;
  password: string;
}

export async function loginPatient(
  input: LoginPatientInput,
): Promise<{patient: PatientProfile; session: AuthSession}> {
  const email = input.email.trim().toLowerCase();
  const phoneDigits = normalizePhone(input.phone);
  if (!phoneDigits) {
    throw new Error('Please enter your registered phone number.');
  }
  const fb = ensureFirebaseInitialized();

  if (fb) {
    try {
      const cred = await firebaseAuth.signInWithEmailAndPassword(
        fb.auth,
        email,
        input.password,
      );
      const authUid = cred.user.uid;
      const snap = await getDoc(doc(fb.db, 'patients', authUid));
      if (!snap.exists()) {
        throw new Error('Patient profile not found in Firestore.');
      }
      const patient = snap.data() as PatientProfile;
      if (normalizePhone(patient.phone) !== phoneDigits) {
        await firebaseAuth.signOut(fb.auth);
        throw new Error('Phone number does not match this patient account.');
      }
      const isoDob = normalizeDobToIso(patient.dob);
      if (isoDob && isoDob !== patient.dob) {
        patient.dob = isoDob;
        updateDoc(doc(fb.db, 'patients', authUid), {dob: isoDob}).catch(
          () => {},
        );
      }
      if (!isValidPatientUid(patient.patientUid ?? '')) {
        const generatedUid = await generateUniquePatientUid(authUid);
        patient.patientUid = generatedUid;
        await updateDoc(doc(fb.db, 'patients', authUid), {
          patientUid: generatedUid,
        });
      }
      const session: AuthSession = {
        role: 'patient',
        authUid: patient.authUid || authUid,
        patientUid: patient.patientUid,
      };
      await saveActiveSession(session);
      return {patient, session};
    } catch (error) {
      throw mapFirebaseError(error);
    }
  }

  // Persistent Demo Mode
  const patients = await readDemoPatients();
  const passwords = await readDemoPasswords();
  const found = Object.values(patients).find(
    p => p.email.toLowerCase() === email,
  );
  if (!found || passwords[email] !== input.password) {
    throw new Error('Invalid email or password. Please check your details.');
  }
  if (normalizePhone(found.phone) !== phoneDigits) {
    throw new Error('Phone number does not match this patient account.');
  }

  if (!isValidPatientUid(found.patientUid ?? '')) {
    found.patientUid = await generateUniquePatientUid(found.authUid);
    patients[found.authUid] = found;
    await writeDemoPatients(patients);
  }

  const session: AuthSession = {
    role: 'patient',
    authUid: found.authUid,
    patientUid: found.patientUid,
  };
  await saveActiveSession(session);
  return {patient: found, session};
}

// --- Google Patient Authentication ---

export type GoogleSignInOutcome =
  | {status: 'cancelled'}
  | {status: 'authenticated'; patient: PatientProfile; session: AuthSession}
  | {
      status: 'needs-registration';
      googlePrefill: {
        authUid: string;
        email: string;
        fullName: string;
        firstName?: string;
        middleName?: string;
        lastName?: string;
      };
    };

export async function signInPatientWithGoogle(): Promise<GoogleSignInOutcome> {
  const fb = ensureFirebaseInitialized();
  if (!fb || !isGoogleSignInConfigured()) {
    throw new Error(
      'Add your Firebase config and googleWebClientId in src/config/firebaseConfig.ts to enable Continue with Google.',
    );
  }

  const gs = getGoogleSignInModule();
  if (!gs) {
    throw new Error(
      'Rebuild the native app once (npx react-native run-android) to activate Google Sign-In.',
    );
  }

  try {
    await gs.GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog: true});
    const response = await gs.GoogleSignin.signIn();

    if (gs.isCancelledResponse(response) || !gs.isSuccessResponse(response)) {
      return {status: 'cancelled'};
    }

    const idToken = response.data.idToken;
    if (!idToken) {
      throw new Error(
        'Google Sign-In did not return an ID token. Check googleWebClientId in firebaseConfig.ts.',
      );
    }

    const credential = firebaseAuth.GoogleAuthProvider.credential(idToken);
    const cred = await firebaseAuth.signInWithCredential(fb.auth, credential);
    const authUid = cred.user.uid;
    const email = (
      cred.user.email ??
      response.data.user.email ??
      ''
    )
      .trim()
      .toLowerCase();
    const fullName = (
      cred.user.displayName ??
      response.data.user.name ??
      ''
    ).trim();
    const givenName = (response.data.user.givenName ?? '').trim();
    const familyName = (response.data.user.familyName ?? '').trim();
    const splitName = splitFullName(fullName);

    const snap = await getDoc(doc(fb.db, 'patients', authUid));
    if (snap.exists()) {
      const patient = {
        ...(snap.data() as PatientProfile),
        authUid: snap.id,
      };
      const isoDob = normalizeDobToIso(patient.dob);
      if (isoDob && isoDob !== patient.dob) {
        patient.dob = isoDob;
        updateDoc(doc(fb.db, 'patients', authUid), {dob: isoDob}).catch(
          () => {},
        );
      }
      if (!isValidPatientUid(patient.patientUid ?? '')) {
        const generatedUid = await generateUniquePatientUid(authUid);
        patient.patientUid = generatedUid;
        await updateDoc(doc(fb.db, 'patients', authUid), {
          patientUid: generatedUid,
        });
      }
      const session: AuthSession = {
        role: 'patient',
        authUid: patient.authUid,
        patientUid: patient.patientUid,
      };
      await saveActiveSession(session);
      return {status: 'authenticated', patient, session};
    }

    return {
      status: 'needs-registration',
      googlePrefill: {
        authUid,
        email,
        fullName,
        firstName: givenName || splitName.firstName,
        middleName: givenName && familyName ? '' : splitName.middleName,
        lastName: familyName || splitName.lastName,
      },
    };
  } catch (error) {
    if (gs.isErrorWithCode(error)) {
      if (error.code === gs.statusCodes.SIGN_IN_CANCELLED) {
        return {status: 'cancelled'};
      }
      if (error.code === gs.statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error(
          'Google Play Services are required on this device for Google Sign-In.',
        );
      }
      if (error.code === '10' || error.code === 'DEVELOPER_ERROR') {
        throw new Error(
          'Google Sign-In configuration mismatch. Add your app SHA-1 and Web Client ID in Firebase Console.',
        );
      }
    }
    throw mapFirebaseError(error);
  }
}

export interface RegisterGooglePatientInput {
  authUid: string;
  fullName?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  phone: string;
  email: string;
  dob: string;
  caretakers: Caretaker[];
}

export async function registerGooglePatient(
  input: RegisterGooglePatientInput,
): Promise<{patient: PatientProfile; session: AuthSession}> {
  const caretakerError = validateCaretakersList(input.caretakers);
  if (caretakerError) {
    throw new Error(caretakerError);
  }

  const fb = ensureFirebaseInitialized();
  if (!fb) {
    throw new Error(
      'Firebase must be configured in src/config/firebaseConfig.ts to register with Google.',
    );
  }
  if (!fb.auth.currentUser || fb.auth.currentUser.uid !== input.authUid) {
    throw new Error('Google session expired. Please tap Continue with Google again.');
  }

  const phoneDigits = normalizePhone(input.phone);
  if (!phoneDigits) {
    throw new Error('Please enter a valid phone number.');
  }
  const trimmedEmail = input.email.trim().toLowerCase();
  const normalizedDob = normalizeDobToIso(input.dob);
  const resolvedName = resolveInputPersonName(input);
  if (!resolvedName.firstName || !resolvedName.fullName) {
    throw new Error('First name is required.');
  }
  const cleanedCaretakers = normalizeCaretakerListForStorage(input.caretakers);

  try {
    await assertPhoneAvailableInFirestore(fb.db, phoneDigits, input.authUid);
    const {
      caretakers: linkedCaretakers,
      caregiverLinkCodes,
    } = await prepareCaretakersWithLinkCodes(cleanedCaretakers);
    const patientUid = await generateUniquePatientUid(input.authUid);

    const profile: PatientProfile = {
      authUid: input.authUid,
      patientUid,
      fullName: resolvedName.fullName,
      firstName: resolvedName.firstName,
      middleName: resolvedName.middleName,
      lastName: resolvedName.lastName,
      phone: input.phone.trim(),
      phoneNormalized: phoneDigits,
      email: trimmedEmail,
      dob: normalizedDob,
      bloodGroup: '',
      triggers: [],
      otherTrigger: '',
      location: {...DEMO_DEFAULT_LOCATION},
      isResidencySameAsCurrent: true,
      caretakers: linkedCaretakers,
      caregiverLinkCodes,
      medications: [],
      onboardingCompleted: false,
      updatedAt: new Date().toISOString(),
    };

    await setDoc(doc(fb.db, 'patients', input.authUid), profile);
    await setDoc(doc(fb.db, 'patientPhones', phoneDigits), {
      authUid: input.authUid,
    });

    const session: AuthSession = {
      role: 'patient',
      authUid: input.authUid,
      patientUid,
    };
    await saveActiveSession(session);
    return {patient: profile, session};
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

// --- Caretaker Authentication ---

export interface LoginCaretakerInput {
  name?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  phone: string;
  email: string;
  linkCode?: string;
  patientUid?: string;
}

function matchCaretakerInPatient(
  patient: PatientProfile,
  input: LoginCaretakerInput,
  code: string,
): Caretaker | null {
  const targetEmail = input.email.trim().toLowerCase();
  const targetPhone = normalizePhone(input.phone);

  return (
    patient.caretakers.find(c => {
      const codeMatch = c.linkCode
        ? c.linkCode.trim() === code
        : Boolean(patient.patientUid && patient.patientUid === code);
      if (!codeMatch) {
        return false;
      }

      const emailMatch = c.email.trim().toLowerCase() === targetEmail;
      const phoneMatch = normalizePhone(c.phone) === targetPhone;
      return emailMatch && phoneMatch;
    }) ?? null
  );
}

export async function loginCaretaker(
  input: LoginCaretakerInput,
): Promise<{
  patient: PatientProfile;
  caretaker: Caretaker;
  session: AuthSession;
}> {
  const code = (input.linkCode ?? input.patientUid ?? '').trim();
  if (!isValidLinkCode(code)) {
    throw new Error('Please enter a valid Patient Link Code.');
  }

  const fb = ensureFirebaseInitialized();

  if (fb) {
    try {
      // Attempt anonymous auth if unauthenticated and anonymous sign-in is enabled
      if (!fb.auth.currentUser) {
        try {
          await firebaseAuth.signInAnonymously(fb.auth);
        } catch {
          // Proceed with Firestore / server fallback
        }
      }

      try {
        let snap = await getDocs(
          query(
            collection(fb.db, 'patients'),
            where('caregiverLinkCodes', 'array-contains', code),
          ),
        );
        if (snap.empty && /^\d{6}$/.test(code)) {
          snap = await getDocs(
            query(
              collection(fb.db, 'patients'),
              where('patientUid', '==', code),
            ),
          );
        }
        if (snap.empty) {
          throw new Error(
            'No patient record found for this Patient Link Code.',
          );
        }

        let matchedPatient: PatientProfile | null = null;
        let matchedCaretaker: Caretaker | null = null;
        for (const patientDoc of snap.docs) {
          const candidate = {
            ...(patientDoc.data() as PatientProfile),
            authUid: patientDoc.id,
          };
          const ct = matchCaretakerInPatient(candidate, input, code);
          if (ct) {
            matchedPatient = candidate;
            matchedCaretaker = ct;
            break;
          }
        }

        if (!matchedPatient || !matchedCaretaker) {
          throw new Error(
            'Phone number, email, or Patient Link Code does not match any caretaker record.',
          );
        }

        const session: AuthSession = {
          role: 'caretaker',
          authUid: matchedPatient.authUid,
          patientUid: matchedPatient.patientUid,
          linkCode: matchedCaretaker.linkCode ?? code,
          caretaker: matchedCaretaker,
        };
        await saveActiveSession(session);
        return {patient: matchedPatient, caretaker: matchedCaretaker, session};
      } catch (clientErr) {
        const fsCode = (clientErr as {code?: string})?.code ?? '';
        if (fsCode === 'permission-denied' || !fb.auth.currentUser) {
          const serverRes = await caretakerLoginOnServer({
            email: input.email,
            phone: input.phone,
            linkCode: code,
          });
          const session: AuthSession = {
            role: 'caretaker',
            authUid: serverRes.patient.authUid,
            patientUid: serverRes.patient.patientUid,
            linkCode: serverRes.caretaker.linkCode ?? code,
            caretaker: serverRes.caretaker,
          };
          await saveActiveSession(session);
          return {
            patient: serverRes.patient,
            caretaker: serverRes.caretaker,
            session,
          };
        }
        throw clientErr;
      }
    } catch (error) {
      throw mapFirebaseError(error);
    }
  }

  // Persistent Demo Mode
  const patients = await readDemoPatients();
  const candidates = Object.values(patients).filter(
    p =>
      (p.caretakers ?? []).some(c => c.linkCode === code) ||
      p.patientUid === code,
  );
  if (candidates.length === 0) {
    throw new Error('No patient record found for this Patient Link Code.');
  }

  for (const candidate of candidates) {
    const matchedCaretaker = matchCaretakerInPatient(candidate, input, code);
    if (matchedCaretaker) {
      const session: AuthSession = {
        role: 'caretaker',
        authUid: candidate.authUid,
        patientUid: candidate.patientUid,
        linkCode: matchedCaretaker.linkCode ?? code,
        caretaker: matchedCaretaker,
      };
      await saveActiveSession(session);
      return {patient: candidate, caretaker: matchedCaretaker, session};
    }
  }

  throw new Error(
    'Phone number, email, or Patient Link Code does not match any caretaker record.',
  );
}

// --- Patient Profile, Onboarding, Caretakers & Medications CRUD ---

export async function getPatientProfile(
  authUid: string,
): Promise<PatientProfile | null> {
  const fb = ensureFirebaseInitialized();
  if (fb) {
    try {
      const snap = await getDoc(doc(fb.db, 'patients', authUid));
      if (!snap.exists()) {
        return null;
      }
      const loaded = {
        ...(snap.data() as PatientProfile),
        authUid: snap.id,
      };
      const isoDob = normalizeDobToIso(loaded.dob);
      if (isoDob && isoDob !== loaded.dob) {
        loaded.dob = isoDob;
        updateDoc(doc(fb.db, 'patients', authUid), {dob: isoDob}).catch(
          () => {},
        );
      }
      return loaded;
    } catch (error) {
      throw mapFirebaseError(error);
    }
  }

  const patients = await readDemoPatients();
  return patients[authUid] ?? null;
}

export function subscribeToPatientProfile(
  authUid: string,
  onUpdate: (profile: PatientProfile) => void,
  onError?: (err: Error) => void,
): () => void {
  const fb = ensureFirebaseInitialized();
  if (!fb) {
    return () => {};
  }
  const ref = doc(fb.db, 'patients', authUid);
  return onSnapshot(
    ref,
    snap => {
      if (snap.exists()) {
        onUpdate({
          ...(snap.data() as PatientProfile),
          authUid: snap.id,
        });
      }
    },
    err => {
      onError?.(mapFirebaseError(err));
    },
  );
}

export interface OnboardingPayload {
  bloodGroup: string;
  triggers: string[];
  otherTrigger?: string;
  location: LocationData;
  isResidencySameAsCurrent: boolean;
}

export async function completePatientOnboarding(
  authUid: string,
  payload: OnboardingPayload,
): Promise<PatientProfile> {
  return updatePatientProfile(authUid, {
    bloodGroup: payload.bloodGroup,
    triggers: payload.triggers,
    otherTrigger: payload.otherTrigger?.trim() ?? '',
    location: payload.location,
    isResidencySameAsCurrent: payload.isResidencySameAsCurrent,
    onboardingCompleted: true,
  });
}

// --- Password Verification, Email Sync & Reset Helpers ---

export function hasPasswordAuthProvider(): boolean {
  const fb = ensureFirebaseInitialized();
  if (!fb) {
    return true;
  }
  const user = fb.auth.currentUser;
  if (!user) {
    return false;
  }
  return user.providerData.some(p => p.providerId === 'password');
}

export async function verifyCurrentUserPassword(password: string): Promise<void> {
  if (!password) {
    throw new Error('Please enter your current password.');
  }
  const fb = ensureFirebaseInitialized();
  if (fb) {
    const user = fb.auth.currentUser;
    if (!user || !user.email) {
      throw new Error('Your login session expired. Please sign in again.');
    }
    try {
      const cred = firebaseAuth.EmailAuthProvider.credential(
        user.email,
        password,
      );
      await firebaseAuth.reauthenticateWithCredential(user, cred);
      return;
    } catch (error) {
      const code = (error as {code?: string})?.code ?? '';
      if (
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/user-mismatch'
      ) {
        throw new Error(
          'Incorrect password. Please try again or tap Forgot Password.',
        );
      }
      throw mapFirebaseError(error);
    }
  }

  const active = await getActiveSession();
  if (!active?.authUid) {
    throw new Error('No active session found.');
  }
  const patients = await readDemoPatients();
  const patient = patients[active.authUid];
  const passwords = await readDemoPasswords();
  const expected = patient ? passwords[patient.email.toLowerCase()] : '';
  if (!expected || expected !== password) {
    throw new Error(
      'Incorrect password. Please try again or tap Forgot Password.',
    );
  }
}

export async function setPasswordForCurrentGoogleUser(
  newPassword: string,
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const fb = ensureFirebaseInitialized();
  if (!fb) {
    return;
  }
  const user = fb.auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Your login session expired. Please sign in again.');
  }
  try {
    const cred = firebaseAuth.EmailAuthProvider.credential(
      user.email,
      newPassword,
    );
    await firebaseAuth.linkWithCredential(user, cred);
  } catch (error) {
    throw mapFirebaseError(error);
  }
}

export async function verifyForgotPasswordWithDob(input: {
  email: string;
  phone: string;
  dob: string;
}): Promise<{resetToken?: string}> {
  const email = input.email.trim().toLowerCase();
  const phoneDigits = normalizePhone(input.phone);
  const dob = input.dob.trim();
  const fb = ensureFirebaseInitialized();

  if (fb) {
    return verifyForgotPasswordIdentityOnServer({email, phone: input.phone, dob});
  }

  const patients = await readDemoPatients();
  const found = Object.values(patients).find(
    p =>
      p.email.toLowerCase() === email &&
      normalizePhone(p.phone) === phoneDigits &&
      normalizeDobToIso(p.dob) === normalizeDobToIso(dob),
  );
  if (!found) {
    throw new Error(
      'Email, phone number, or date of birth does not match any patient account.',
    );
  }
  return {resetToken: 'demo_dob_verified'};
}

export async function resetPasswordWithDobVerification(input: {
  email: string;
  phone: string;
  dob: string;
  newPassword: string;
  resetToken?: string;
}): Promise<void> {
  const email = input.email.trim().toLowerCase();
  const phoneDigits = normalizePhone(input.phone);
  const dob = input.dob.trim();
  const fb = ensureFirebaseInitialized();

  if (fb) {
    if (!input.resetToken) {
      throw new Error('Please verify your Email, Phone, and Date of Birth first.');
    }
    await resetForgottenPasswordOnServer({
      email,
      phone: input.phone,
      dob,
      newPassword: input.newPassword,
      resetToken: input.resetToken,
    });
    return;
  }

  const patients = await readDemoPatients();
  const found = Object.values(patients).find(
    p =>
      p.email.toLowerCase() === email &&
      normalizePhone(p.phone) === phoneDigits &&
      normalizeDobToIso(p.dob) === normalizeDobToIso(dob),
  );
  if (!found) {
    throw new Error(
      'Email, phone number, or date of birth does not match any patient account.',
    );
  }
  const passwords = await readDemoPasswords();
  passwords[email] = input.newPassword;
  await writeDemoPasswords(passwords);
}

export async function checkPhoneAvailableForSignup(
  phone: string,
): Promise<boolean> {
  const phoneDigits = normalizePhone(phone);
  if (!phoneDigits) {
    return false;
  }
  const fb = ensureFirebaseInitialized();
  if (fb) {
    return checkPhoneAvailableOnServer(phone);
  }
  const patients = await readDemoPatients();
  return !Object.values(patients).some(
    p => normalizePhone(p.phone) === phoneDigits,
  );
}

export async function updatePatientProfile(
  authUid: string,
  updates: Partial<PatientProfile>,
): Promise<PatientProfile> {
  const normalizedUpdates: Partial<PatientProfile> = {
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  if (
    updates.firstName !== undefined ||
    updates.middleName !== undefined ||
    updates.lastName !== undefined
  ) {
    const resolved = resolveInputPersonName(updates);
    normalizedUpdates.firstName = resolved.firstName;
    normalizedUpdates.middleName = resolved.middleName;
    normalizedUpdates.lastName = resolved.lastName;
    normalizedUpdates.fullName = resolved.fullName;
  } else if (typeof updates.fullName === 'string') {
    const split = splitFullName(updates.fullName);
    normalizedUpdates.fullName = updates.fullName.trim();
    normalizedUpdates.firstName = split.firstName;
    normalizedUpdates.middleName = split.middleName;
    normalizedUpdates.lastName = split.lastName;
  }
  if (typeof updates.phone === 'string') {
    const digits = normalizePhone(updates.phone);
    if (digits) {
      normalizedUpdates.phone = updates.phone.trim();
      normalizedUpdates.phoneNormalized = digits;
    }
  }
  if (typeof updates.email === 'string') {
    normalizedUpdates.email = updates.email.trim().toLowerCase();
  }
  if (typeof updates.dob === 'string') {
    normalizedUpdates.dob = normalizeDobToIso(updates.dob);
  }

  const fb = ensureFirebaseInitialized();
  if (fb) {
    try {
      const ref = doc(fb.db, 'patients', authUid);
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists()
        ? (existingSnap.data() as PatientProfile)
        : null;
      const oldPhoneDigits = existingData
        ? normalizePhone(existingData.phoneNormalized || existingData.phone)
        : '';

      if (normalizedUpdates.phoneNormalized) {
        await assertPhoneAvailableInFirestore(
          fb.db,
          normalizedUpdates.phoneNormalized,
          authUid,
        );
      }

      const nextEmail = normalizedUpdates.email;
      const oldEmail = existingData?.email?.trim().toLowerCase();
      if (nextEmail && oldEmail && nextEmail !== oldEmail) {
        const currentUser = fb.auth.currentUser;
        if (!currentUser) {
          throw new Error('Your login session expired. Please sign in again.');
        }
        const idToken = await currentUser.getIdToken(true);
        await updateAuthEmailOnServer({
          idToken,
          newEmail: nextEmail,
        });
        await currentUser.reload().catch(() => {});
      }

      await updateDoc(ref, normalizedUpdates);
      if (normalizedUpdates.phoneNormalized) {
        await setDoc(doc(fb.db, 'patientPhones', normalizedUpdates.phoneNormalized), {
          authUid,
        });
        if (
          oldPhoneDigits &&
          oldPhoneDigits !== normalizedUpdates.phoneNormalized
        ) {
          await deleteDoc(doc(fb.db, 'patientPhones', oldPhoneDigits)).catch(
            () => {},
          );
        }
      }
      const refreshed = await getDoc(ref);
      if (!refreshed.exists()) {
        throw new Error('Updated profile could not be retrieved.');
      }
      return {
        ...(refreshed.data() as PatientProfile),
        authUid: refreshed.id,
      };
    } catch (error) {
      throw mapFirebaseError(error);
    }
  }

  const patients = await readDemoPatients();
  if (normalizedUpdates.phoneNormalized) {
    const conflict = Object.values(patients).some(
      p =>
        p.authUid !== authUid &&
        normalizePhone(p.phone) === normalizedUpdates.phoneNormalized,
    );
    if (conflict) {
      throw new Error('An account with this phone number already exists.');
    }
  }
  const current = patients[authUid];
  if (!current) {
    throw new Error('Patient profile not found.');
  }
  if (
    normalizedUpdates.email &&
    normalizedUpdates.email !== current.email.toLowerCase()
  ) {
    const passwords = await readDemoPasswords();
    const existingPwd = passwords[current.email.toLowerCase()];
    if (existingPwd) {
      delete passwords[current.email.toLowerCase()];
      passwords[normalizedUpdates.email] = existingPwd;
      await writeDemoPasswords(passwords);
    }
  }
  const next: PatientProfile = {
    ...current,
    ...normalizedUpdates,
  };
  patients[authUid] = next;
  await writeDemoPatients(patients);
  return next;
}

export async function saveCaretakers(
  authUid: string,
  caretakers: Caretaker[],
): Promise<PatientProfile> {
  if (caretakers.length < MIN_CARETAKERS || caretakers.length > MAX_CARETAKERS) {
    throw new Error(
      `Caretakers must contain between ${MIN_CARETAKERS} and ${MAX_CARETAKERS} entries.`,
    );
  }
  const validationError = validateCaretakersList(caretakers);
  if (validationError) {
    throw new Error(validationError);
  }

  const currentPatient = await getPatientProfile(authUid);
  const existingCodeById = new Map<string, string>();
  for (const existing of currentPatient?.caretakers ?? []) {
    if (existing.linkCode && isValidLinkCode(existing.linkCode)) {
      existingCodeById.set(existing.id, existing.linkCode);
    }
  }

  // Always preserve permanent Patient Link Codes assigned to existing caretakers
  const mergedWithPermanentCodes = caretakers.map(ct => {
    const permanentCode = ct.linkCode || existingCodeById.get(ct.id);
    return permanentCode ? {...ct, linkCode: permanentCode} : ct;
  });

  const {
    caretakers: preparedCaretakers,
    caregiverLinkCodes,
  } = await prepareCaretakersWithLinkCodes(mergedWithPermanentCodes);

  return updatePatientProfile(authUid, {
    caretakers: preparedCaretakers,
    caregiverLinkCodes,
  });
}

const FIRESTORE_SAVE_TIMEOUT_MS = 5000;

export async function saveMedications(
  authUid: string,
  medications: MedicationItem[],
  currentSnapshot?: PatientProfile | null,
): Promise<PatientProfile> {
  const cleanMeds: MedicationItem[] = medications.map(m => {
    const item: MedicationItem = {
      id: m.id,
      name: m.name,
      dosageType: m.dosageType,
      time: m.time,
      isEnabled: Boolean(m.isEnabled),
      reminderType: m.reminderType === 'notification' ? 'notification' : 'alarm',
      repeatMode:
        m.repeatMode === 'once' || m.repeatMode === 'weekly'
          ? m.repeatMode
          : 'daily',
    };
    if (item.repeatMode === 'weekly' && Array.isArray(m.repeatDays)) {
      item.repeatDays = Array.from(
        new Set(m.repeatDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6)),
      ).sort((a, b) => a - b);
    }
    return item;
  });
  const updatedAt = new Date().toISOString();

  const fb = ensureFirebaseInitialized();
  if (fb) {
    try {
      const ref = doc(fb.db, 'patients', authUid);
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(
            new Error(
              'Saving to server took too long. Check your internet connection.',
            ),
          );
        }, FIRESTORE_SAVE_TIMEOUT_MS);
      });

      try {
        await Promise.race([
          updateDoc(ref, {
            medications: cleanMeds,
            updatedAt,
          }),
          timeoutPromise,
        ]);
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }

      if (currentSnapshot && currentSnapshot.authUid === authUid) {
        return {
          ...currentSnapshot,
          medications: cleanMeds,
          updatedAt,
        };
      }
      const refreshed = await getDoc(ref);
      if (refreshed.exists()) {
        return {
          ...(refreshed.data() as PatientProfile),
          authUid: refreshed.id,
        };
      }
      throw new Error('Updated profile could not be retrieved.');
    } catch (error) {
      throw mapFirebaseError(error);
    }
  }

  return updatePatientProfile(authUid, {medications: cleanMeds});
}

export async function updateCaretakerOwnName(
  authUid: string,
  caretakerId: string,
  nameInput:
    | string
    | {firstName: string; middleName?: string; lastName?: string},
): Promise<{patient: PatientProfile; caretaker: Caretaker}> {
  const resolvedName =
    typeof nameInput === 'string'
      ? resolveInputPersonName({fullName: nameInput})
      : resolveInputPersonName(nameInput);

  if (typeof nameInput === 'string') {
    if (!resolvedName.fullName) {
      throw new Error('Name cannot be empty.');
    }
  } else {
    if (!resolvedName.firstName) {
      throw new Error('First name cannot be empty.');
    }
  }

  const currentPatient = await getPatientProfile(authUid);
  if (!currentPatient) {
    throw new Error('Patient profile not found.');
  }

  let updatedCaretaker: Caretaker | null = null;
  const nextCaretakers = currentPatient.caretakers.map(c => {
    if (c.id === caretakerId) {
      updatedCaretaker = {
        ...c,
        fullName: resolvedName.fullName,
        firstName: resolvedName.firstName,
        middleName: resolvedName.middleName,
        lastName: resolvedName.lastName,
      };
      return updatedCaretaker;
    }
    return c;
  });

  if (!updatedCaretaker) {
    throw new Error('Caretaker record not found.');
  }

  const updatedPatient = await updatePatientProfile(authUid, {
    caretakers: nextCaretakers,
  });
  return {patient: updatedPatient, caretaker: updatedCaretaker};
}

export async function logoutSession(): Promise<void> {
  const fb = ensureFirebaseInitialized();
  if (fb && fb.auth.currentUser) {
    try {
      await firebaseAuth.signOut(fb.auth);
    } catch {
      // Ignore signout error when clearing local session
    }
  }
  const gs = getGoogleSignInModule();
  if (gs && isGoogleSignInConfigured()) {
    try {
      await gs.GoogleSignin.signOut();
    } catch {
      // Safe no-op if user wasn't signed in via Google
    }
  }
  await saveActiveSession(null);
}
