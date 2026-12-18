# Aerion — Respiratory Health & AQI Management

Aerion is a branded React Native (TypeScript) mobile application for asthma/inhaler management, real-time Air Quality Index (AQI) alerts, caretaker coordination, and swipe-up SOS assistance, backed by Firebase Authentication and Cloud Firestore.

## Architecture Overview

- `src/theme/theme.ts` — Strict 5-color palette (`#A8CFF0`, `#BABABA`, `#FFECB5`, `#FFFFFF`, `#000000`) and typography tokens (`AmazonEmber-Bold` and `AdobeClean-Regular`).
- `src/components/` — Reusable UI primitives including `<AppLogo />` (`assets/logo.png` in a circular frame), `<CustomBottomBar />` (curved center notch + Reanimated/Gesture-Handler swipe-up SOS), `<SideDrawer />` (50% right-edge animated drawer), `<AqiAdvisoryCard />`, `<LocationSelector />`, `<FormInput />`, `<PrimaryButton />`.
- `src/services/firebase.ts` — Firebase Auth + Cloud Firestore CRUD under `patients/{authUid}` (including unique 6-digit `patientUid`, caretaker verification, and automatic persistent Demo Mode when placeholder Firebase keys are present).
- `src/services/aqiService.ts` — Live US AQI lookup via Open-Meteo Geocoding & Air Quality APIs with deterministic offline/demo city fallback.
- `src/services/alarmService.ts` — High-priority daily medication/inhaler alarms via `@notifee/react-native` (`AlarmType.SET_ALARM_CLOCK`, `AndroidCategory.ALARM`, `fullScreenAction`, `bypassDnd`, iOS `critical` alerts).
- `src/screens/` — Splash & Role Selection, Patient Hub/Sign Up/Login, Caretaker Login, First-Time Profile Onboarding, Home Dashboard, Report, Medications, Profile, Caretakers, AI Voice Call, About Us, and modular bottom-bar tab stubs.

## Setup Instructions

### 1. Custom Fonts (`Amazon Ember Bold` & `Adobe Clean Regular`)
Drop the font files into `assets/fonts/`:
- `assets/fonts/AmazonEmber-Bold.ttf`
- `assets/fonts/AdobeClean-Regular.ttf`

Then link them into iOS and Android native bundles:
```bash
npx react-native-asset
```

### 2. Firebase Configuration
Edit `src/config/firebaseConfig.ts` and replace the placeholder strings with your Firebase Web SDK credentials.

Recommended Cloud Firestore rules for `patients/{authUid}`:
- Authenticated patients can read/write `patients/{request.auth.uid}`.
- Caretaker login queries `patients` by `patientUid` and verifies `caretakers` credentials (`signInAnonymously` supported).

### 3. Run Tests & Type Check
```bash
npx tsc --noEmit
npm test
npm run lint
```

### 4. Run on Device / Emulator
```bash
# Android
npx react-native run-android

# iOS (macOS)
cd ios && pod install && cd ..
npx react-native run-ios
```
