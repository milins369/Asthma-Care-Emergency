# Aerion — Asthma Care & Emergency Companion

**Aerion** is a full-stack asthma management and emergency-assistance platform built with a **React Native (`0.79.2`, TypeScript)** Android app and a **FastAPI** AI/voice/reporting backend backed by **AWS DynamoDB & S3**, **Firebase Auth/Firestore**, **Google Health Connect**, and **Cloudflare**.

> **Medical Disclaimer:** Aerion provides wellness tracking, reminders, educational guidance, and supportive summaries. It does not diagnose medical conditions, invent missing health data, or recommend changing prescribed medications. In an emergency, dial emergency services (`112`) immediately.

---

## Key Features

### Patient App (`AerionAppF`)
- **Live Air Quality Index (AQI):** Foreground approximate location detection (with GPS, Android LocationManager, IP, and saved-city fallbacks), cached instant hydration, pollutant breakdown, forecast, and destination AQI checker.
- **Swipe-Up Emergency SOS:** Elevated center dock orb with tactile swipe-to-mid-screen confirmation modal, direct `112` dialing, and one-tap caregiver calling.
- **Medication & Inhaler Alarms:** Exact local Android alarm notifications (`@notifee/react-native` + native alarm sound service) with repeat schedules (`Single` / `Daily` / `Weekly`). Doses are marked **Taken** directly from the ringing alarm notification (read-only status in the listing) and synced for daily adherence tracking.
- **Smartwatch / Fitness Belt Monitoring:** Connects to Health Connect-compatible brands (Samsung, Google, Garmin, Amazfit, Titan, Fastrack, Redmi, Realme, OnePlus, and others) to display Heart Rate range graphs and SpO₂ readings with exact reading timestamps and threshold alerting.
- **Guided Breathwork (EN / हिंदी):** Calm asthma-friendly `1:2` inhale/exhale pacing (`Moderate: 2.5s / 5s`, `Slow: 3.5s / 7s`) with duration options (`10`, `20`, `45` min) and voice cues.
- **Asthma FAQs Assistant:** Fast, grounded Q&A backed by Aerion's S3 asthma guide with automatic sanitization (no raw filenames, URLs, chunks, or citations exposed) and off-topic filtering.
- **Aerion Voice Check-In:** Bilingual Hindi/English spoken check-in powered by `sherpa-onnx` ASR and `piper-tts` voices (enforced limit of `2` sessions per calendar date, partial session persistence on exit).
- **24-Hour Wellness Reports (EN + हिंदी):** Single unified report card analyzing recorded triggers, AQI, medication adherence, breathwork (`12 AM – 12 AM`), FAQ questions, voice check-ins, and wearable alerts (omitted automatically when no watch data/alerts exist). Generates English first, translates **every** field 1:1 into Hindi, respects a 24-hour cooldown, and shows a supportive first-day snapshot during the first 24 hours after install.
- **Check Your Inhaler:** Educational overview plus embedded video guides for Metered-Dose Inhalers (MDI), Spacers, and Dry Powder Inhalers (DPI).
- **Caregiver Linking & Dashboard:** Patients can register up to 4 caregivers, each with a unique 9-character Patient Link Code. Caregivers view the patient's live AQI, blood group, active alarms, and 24-hour wellness report addressed directly by patient name.
- **Balanced Light & Dark Mode:** Persistent theme (`@aerion_theme`) toggled via a one-tap circular Moon/Sun button in the side drawer with an expanding circular reveal transition, elevated charcoal surfaces (`#121417` → `#30353D`), WCAG-safe contrast, and dark-safe AQI palettes.
- **Locked Portrait & App Hygiene:** Portrait-locked UI, persistent session caching, `"Do you want to confirm changes?"` profile edit flow, `"Do you want to sign out?"` confirmation dialog, and smooth screen transitions.

---

## Architecture

```mermaid
flowchart LR
  App["Aerion Android App (React Native)"] -->|"HTTPS / AQI"| Proxy["Cloudflare Worker AQI Proxy"]
  App -->|"Auth & Profiles"| FB["Firebase Auth + Firestore"]
  App -->|"HR & SpO2"| HC["Google Health Connect"]
  App -->|"HTTPS (Cloudflare Tunnel)"| API["aerion_ai_api.py (FastAPI + Docker)"]
  API -->|"FAQ Guide & Audio"| S3["AWS S3"]
  API -->|"Activities & Alerts"| DDB["AWS DynamoDB"]
  API -->|"Reports & Cache"| SQL["SQLite (/app/data/aerion_internal.db)"]
  API -->|"LLM / Backup"| LLM["OpenRouter / Google AI Studio (Gemini)"]
  API -->|"Local ASR & TTS"| Voice["sherpa-onnx + Piper TTS"]
```

---

## Repository Structure

```text
Asthma-Care-Emergency/
├── AerionAppF/                          # React Native 0.79.2 (TypeScript) Android app
│   ├── src/
│   │   ├── components/                  # Bottom dock, SOS orb, SideDrawer, AQI card, modals, pickers
│   │   ├── config/                      # Firebase & backend endpoint config
│   │   ├── context/                     # AppContext (auth, AQI, alarms, location)
│   │   ├── navigation/                  # AppNavigator & route caching
│   │   ├── screens/                     # Home, Wearable, Breathwork, Medications, FAQs, Voice, Report, Caregiver...
│   │   ├── services/                    # AI, AQI, location, alarms, wearables, Firebase, report history
│   │   ├── theme/                       # LIGHT/DARK color tokens, ThemeContext, motion, typography
│   │   └── utils/                       # Validation, AQI helpers, location matching
│   ├── cloudflare-worker/               # Cloudflare Worker AQI proxy
│   ├── android/                         # Native Android project (Health Connect, video view, alarms)
│   └── __tests__/                       # Jest unit & component tests
├── aerion_ai_api.py                     # Primary FastAPI bridge (FAQ, Voice, Wearable, Adherence, Reports)
├── aerion_dynamodb.py                   # DynamoDB activity helpers
├── chatbot3_with_question_analytics_dynamodb.py  # Grounded S3 RAG + Strands agent module
├── voicebot_dynamodb.py                 # Offline EN/HI ASR + TTS voicebot module
├── main.py                              # Standalone Amazon Bedrock historical report API
├── Dockerfile                           # Production container image for aerion_ai_api.py
├── docker-compose.yml                   # Runs aerion-api + cloudflared tunnel together
├── render.yaml                          # Ready-to-use cloud deploy blueprint (Render)
├── requirements.aerion.txt              # Python dependencies for aerion_ai_api.py
├── requirements.txt                     # Python dependencies for main.py (Bedrock API)
├── .env.example                         # Safe environment variable template
└── start_aerion_hidden.vbs              # Optional hidden local launcher (Windows)
```

---

## Backend Setup & Deployment

### 1. Configure Environment Variables

Copy [`.env.example`](.env.example) to `.env` (never commit `.env`):

```powershell
Copy-Item .env.example .env
```

Fill in your values:
- `AWS_REGION` (default `ap-southeast-2`)
- `ACTIVITIES_TABLE` (`AerionPatientActivities`)
- `WEARABLE_TABLE` (`Aerion_Wearable_Alerts`)
- `ASTHMA_SOURCE` (`s3`)
- `OPENROUTER_API_KEY` (primary LLM key, optional if using Gemini)
- `GEMINI_API_KEY` (backup Google AI Studio key from https://aistudio.google.com/app/apikey)

Ensure your AWS credentials are configured via `~/.aws/credentials` (do not hardcode AWS keys in code or `.env`).

### 2. Run With Docker Compose (Recommended)

Requires **Docker Desktop** running. Existing local `./models` and `./data` folders are mounted into the container so voice models and SQLite history persist across restarts:

```powershell
docker compose up -d --build
```

Check container status and find the generated Cloudflare Tunnel HTTPS URL:

```powershell
docker compose ps
docker logs aerion-cloudflared
```

Copy the `https://<subdomain>.trycloudflare.com` URL into `DEFAULT_AI_BACKEND_URL` in [`AerionAppF/src/config/aiBackendConfig.ts`](AerionAppF/src/config/aiBackendConfig.ts) if the tunnel container is recreated (or switch to a named Cloudflare tunnel for a permanent URL).

> **Cloud hosting:** You can also deploy [`Dockerfile`](Dockerfile) directly to Render, Railway, or Fly.io using [`render.yaml`](render.yaml).

### 3. Run Locally Without Docker

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.aerion.txt
$env:ASTHMA_SOURCE = "s3"
$env:AERION_PRELOAD_VOICE = "1"
$env:WEARABLE_AWS_REGION = "ap-southeast-2"
.\.venv\Scripts\python.exe -m uvicorn aerion_ai_api:app --host 127.0.0.1 --port 8020
```

Expose with Cloudflare Tunnel in a second terminal (or launch both hidden via `start_aerion_hidden.vbs`):

```powershell
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8020
```

### Key API Endpoints (`aerion_ai_api.py`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Service liveness, S3 KB chunk count, and voice readiness |
| `POST` | `/chat` | Grounded asthma FAQ answer (with sanitized output and async analytics) |
| `GET` | `/voice/quota/{patient_id}` | Daily voice check-in usage (`limit: 2` per date) |
| `POST` | `/voice/start` | Start bilingual voice check-in (`429` when daily limit reached) |
| `POST` | `/voice/{session_id}/turn` | Process spoken turn WAV & return next audio prompt |
| `POST` | `/voice/{session_id}/abandon` | Persist partial/interrupted voice session |
| `POST` | `/wearable/readings` | Evaluate HR/SpO₂ thresholds & forward alerts |
| `POST` | `/medications/adherence` | Record medication alarm completion |
| `POST` | `/activities/daily-status` | Record daily medication / breathwork completion flags |
| `GET` | `/report/{patient_id}` | Fetch cached 24-hour report & cooldown status |
| `POST` | `/report/generate` | Generate EN report + 1:1 Hindi translation (24h cooldown) |
| `POST` | `/report/ensure-hindi/{patient_id}` | Translate a cached report completely into Hindi |

---

## Standalone Bedrock Report Service (`main.py`)

To run the standalone Amazon Bedrock historical report endpoint separately:

```powershell
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Send `POST /reports/complete` with header `x-api-key: <REPORT_API_KEY>` and body `{"patient_id": "123456"}`.

---

## Mobile App Setup (`AerionAppF`)

### Install & Run (Android)

```powershell
cd AerionAppF
npm install
npx react-native start
npx react-native run-android
```

### Type Check & Tests

```powershell
cd AerionAppF
npx tsc --noEmit
npm test
```

### Build Release APK (Android)

```powershell
cd AerionAppF\android
.\gradlew.bat assembleRelease
```

Output APK: `AerionAppF\android\app\build\outputs\apk\release\app-release.apk`

---

## Security & Production Checklist

- **Never commit secrets or patient data:** `.env`, `data/`, `models/`, `*.db`, `*.keystore`, `*.apk`, session transcripts (`aerion_*_session-*.json`), and local venvs are excluded in [`.gitignore`](.gitignore).
- **Restrict Firebase client key:** Restrict the public Web API key in Google Cloud Console to Android package `com.aerion` + SHA-1 and approved web origins.
- **Tighten Firestore rules before public launch:** Move caregiver lookup/writes behind a verified server endpoint (e.g., Cloudflare Worker) and restrict `patients/{authUid}` updates to `request.auth.uid == authUid` in [`AerionAppF/firestore.rules`](AerionAppF/firestore.rules).
- **Release signing:** Replace the template `debug.keystore` signing config in `AerionAppF/android/app/build.gradle` with a private upload keystore stored outside git before publishing to Google Play.
- **API hardening:** Configure `AERION_CORS_ORIGINS`, add authenticated bearer/API-key enforcement on backend routes, and run the Docker container as a non-root user for public production deployments.

---

## Creators

- **Nevil Patel** — Co-Creator & Engineering · [LinkedIn](https://www.linkedin.com/in/nevilpatel90) · [GitHub](https://github.com/NevilPatel-31)
- **Milin Shah** — Co-Creator & Engineering · [LinkedIn](https://www.linkedin.com/in/milin-shahh) · [GitHub](https://github.com/milins369)
