export interface FirebaseAppConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  /**
   * Web Client ID from Firebase Console -> Authentication -> Sign-in method -> Google -> Web SDK configuration.
   * Needed for one-tap "Continue with Google" alongside Email/Phone/Password login.
   */
  googleWebClientId?: string;
}

/**
 * Replace these placeholder values with your Firebase project's Web SDK
 * configuration from Firebase Console -> Project Settings -> General.
 *
 * While placeholder values remain, Aerion automatically operates in
 * persistent local Demo Mode seeded with patientUid "123456".
 */
export const FIREBASE_CONFIG: FirebaseAppConfig = {
  apiKey: 'AIzaSyDS4M9ys3jSZPXf1Lr9ltZ8u_Kg9wzdHeU',
  authDomain: 'aerion-ce.firebaseapp.com',
  projectId: 'aerion-ce',
  storageBucket: 'aerion-ce.firebasestorage.app',
  messagingSenderId: '809997474691',
  appId: '1:809997474691:web:f4c482d51dcc8ecb2e34b6',
  googleWebClientId: '809997474691-iught201fkh5fhg5dcetmsdooqrje10u.apps.googleusercontent.com',
};

export function isFirebaseConfigured(
  config: FirebaseAppConfig = FIREBASE_CONFIG,
): boolean {
  return Boolean(
    config.apiKey &&
      !config.apiKey.startsWith('YOUR_') &&
      config.projectId &&
      !config.projectId.startsWith('YOUR_') &&
      config.appId &&
      !config.appId.startsWith('YOUR_'),
  );
}

export function isGoogleSignInConfigured(
  config: FirebaseAppConfig = FIREBASE_CONFIG,
): boolean {
  const clientId = config.googleWebClientId?.trim() ?? '';
  return Boolean(
    isFirebaseConfigured(config) &&
      clientId.length > 0 &&
      !clientId.startsWith('YOUR_'),
  );
}
