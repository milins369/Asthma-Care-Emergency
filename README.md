<div align="center">

# Aerion

### Smart Asthma Care, Real-Time Air Quality & Emergency Companion

*Helping asthma patients breathe easier every day — with proactive air quality alerts, guided breathwork, medication alarms, wearable vitals monitoring, bilingual voice check-ins, and compassionate AI-powered wellness reports.*

<p>
  <a href="https://aerion-asthma.aerion-live-2026.workers.dev">
    <img src="https://img.shields.io/badge/Live%20Website-Visit%20Aerion-5B9BD5?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Live Website" />
  </a>
  <a href="https://github.com/milins369/Asthma-Care-Emergency/releases/latest/download/Aerion-release.apk">
    <img src="https://img.shields.io/badge/Download-Android%20APK-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Download Android APK" />
  </a>
  <a href="https://github.com/NevilPatel-31/Aerion-web-download">
    <img src="https://img.shields.io/badge/Website%20Repo-GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="Website Repository" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React%20Native-0.79.2-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React Native" />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/FastAPI-Python%203.12-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/AWS-DynamoDB%20%26%20S3-FF9900?style=flat-square&logo=amazonaws&logoColor=white" alt="AWS" />
  <img src="https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black" alt="Firebase" />
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
</p>

</div>

---

## Quick Links

| Resource | Link |
| --- | --- |
| **Live Website** | [aerion-asthma.aerion-live-2026.workers.dev](https://aerion-asthma.aerion-live-2026.workers.dev) |
| **Android App (APK Download)** | [Download Aerion Release APK](https://github.com/milins369/Asthma-Care-Emergency/releases/latest/download/Aerion-release.apk) |
| **Website Repository** | [NevilPatel-31/Aerion-web-download](https://github.com/NevilPatel-31/Aerion-web-download) |

---

## Why Aerion?

Managing asthma means juggling shifting air quality, daily inhalers, nighttime symptoms, unexpected triggers, and emergency readiness — often spread across disconnected apps.

Winter brings cold air, seasonal infections, and changing air quality, which can trigger asthma symptoms and make breathing more difficult. Aerion aims to tackle these challenges through AI-powered asthma assistance, medication reminders, wearable monitoring, breathing exercise tracking, and personalized health reports. Built using AWS services, Aerion helps people stay informed, monitor their health, and manage asthma more proactively throughout the winter season.

**Aerion** brings everything together in one calm, fast, portrait-first mobile companion designed for **both patients and their caregivers**, supporting **English and Hindi (`हिंदी`)** and featuring a balanced **Light & Dark Mode** experience.

---

## Core Features

### For Patients

- **Real-Time Air Quality Index (AQI)**  
  Automatically monitors local air quality using approximate foreground location, displays pollutant breakdowns (`PM2.5`, `PM10`, `O₃`, `NO₂`, `SO₂`), forecasts upcoming days, and includes a **Destination AQI Checker** so patients can plan travel safely around triggers.

- **One-Swipe Emergency SOS**  
  An elevated center **SOS** orb in the navigation dock triggers an immediate confirmation dialog with one-tap emergency calling (`112`) and quick-dial access to registered caregivers.

- **Medication & Inhaler Alarms**  
  Reliable, exact Android alarms (`Single`, `Daily`, or `Weekly`) for rescue inhalers, controllers, nebulizers, tablets, and nasal sprays. Doses are confirmed directly from the ringing alarm notification (`Mark Taken`) to accurately track daily adherence.

- **Smartwatch & Fitness Belt Monitoring (Health Connect)**  
  Integrates with Google Health Connect-compatible wearables — including Samsung, Google, Garmin, Amazfit, Titan, Fastrack, Redmi, Realme, and OnePlus — to chart Heart Rate ranges and SpO₂ readings with exact reading timestamps and proactive threshold alerts.

- **Guided Breathwork (`EN` / `हिंदी`)**  
  Calming asthma-friendly `1:2` inhale-to-exhale guided meditation sessions in **Moderate** (`2.5s / 5s`) and **Slow** (`3.5s / 7s`) paces for `10`, `20`, or `45` minutes, with spoken guidance cues in English and Hindi.

- **Instant Asthma FAQs Assistant**  
  Conversational, grounded asthma Q&A powered by a curated knowledge base — answering patient doubts cleanly and politely declining off-topic questions.

- **Bilingual AI Voice Check-In (`EN` / `हिंदी`)**  
  A calm, hands-free spoken check-in experience powered by speech recognition and natural neural voice synthesis (`sherpa-onnx` + `Piper TTS`), allowing up to two structured daily check-ins to capture symptoms, triggers, sleep quality, and medication usage.

- **Compassionate 24-Hour Wellness Reports (`EN` + `हिंदी`)**  
  Generates an uplifting, fact-grounded daily report inside a single unified frosted card — covering triggers, AQI exposure, medication adherence, breathwork, FAQ questions, voice check-in notes, and wearable alerts — with full 1:1 English-to-Hindi translation.

- **Check Your Inhaler**  
  Evidence-based inhaler technique overview paired with embedded step-by-step video guides for **Metered-Dose Inhalers (MDI)**, **MDI with Spacer**, and **Dry Powder Inhalers (DPI)**.

- **Thoughtful Design & Dark Mode**  
  Clean typography (`Amazon Ember`), smooth low-latency transitions, and a persistent **Light / Dark Mode** toggle with an expanding circular reveal animation.

### For Caregivers

- **Seamless Patient Linking**  
  Patients can register up to **4 trusted caregivers**, each receiving a unique 9-character **Patient Link Code** for instant read-access onboarding.

- **Dedicated Caregiver Dashboard**  
  Monitor the patient's live local AQI, blood group, active medication alarms, and full 24-hour wellness reports (in English or Hindi) from a dedicated caregiver experience.

---

## Architecture

```mermaid
flowchart LR
  App["Aerion Android App (React Native)"] -->|"HTTPS / AQI"| Worker["Cloudflare Worker AQI Proxy"]
  App -->|"Auth & Profiles"| Firebase["Firebase Auth & Firestore"]
  App -->|"HR & SpO2"| HC["Google Health Connect"]
  App -->|"HTTPS API"| Backend["FastAPI AI & Voice Backend"]
  Backend -->|"Knowledge Base & Audio"| S3["AWS S3"]
  Backend -->|"Activities & Alerts"| DDB["AWS DynamoDB"]
  Backend -->|"Reports & Sync"| Store["Persistent SQLite Store"]
  Backend -->|"LLM Summaries"| LLM["OpenRouter / Google AI Studio"]
  Backend -->|"Bilingual Speech"| Speech["sherpa-onnx & Piper TTS"]
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Mobile App** | React Native `0.79.2`, TypeScript, React Navigation, Reanimated, Gesture Handler, SVG, Notifee |
| **Health & Location** | Google Health Connect, Foreground Location & Reverse Geocoding |
| **Web & Edge** | Cloudflare Workers (AQI Proxy & Web Download Portal), Cloudflare Tunnel |
| **Backend API** | Python `3.12`, FastAPI, Uvicorn, Pydantic, Docker & Docker Compose |
| **AI & Speech** | Strands Agents, OpenRouter, Google AI Studio (Gemini), `sherpa-onnx`, Piper TTS |
| **Cloud & Auth** | AWS DynamoDB, AWS S3, Amazon Bedrock, Firebase Authentication & Firestore |

---

## How to Install the Android App

1. Open the [**Aerion APK Download Link**](https://github.com/milins369/Asthma-Care-Emergency/releases/latest/download/Aerion-release.apk) on your Android device (or visit the [official download website](https://aerion-asthma.aerion-live-2026.workers.dev)).
2. Allow **Install unknown apps** if prompted by Android.
3. Launch **Aerion**, grant approximate foreground location access for local AQI alerts, and sign up as a **Patient** or link with a **Patient Link Code** as a **Caregiver**.

---

## Running Locally (Developers)

### Backend (`Docker Compose`)

```bash
cp .env.example .env
# Add your environment configuration values to .env
docker compose up -d --build
```

### Mobile App (`React Native`)

```bash
cd AerionAppF
npm install
npx react-native run-android
```

---

## Medical Disclaimer

Aerion is designed to support asthma self-awareness, daily habit consistency, and emergency readiness. It does **not** diagnose medical conditions, fabricate missing health data, or recommend changes to prescribed medications. Always consult a qualified healthcare professional for medical advice, and call local emergency services (`112`) during a severe asthma attack.

---

## Creators

<div align="center">

| Creator | Role | Connect |
| --- | --- | --- |
| **Nevil Patel** | Co-Creator & Engineering | [LinkedIn](https://www.linkedin.com/in/nevilpatel90) · [GitHub](https://github.com/NevilPatel-31) |
| **Milin Shah** | Co-Creator & Engineering | [LinkedIn](https://www.linkedin.com/in/milin-shahh) · [GitHub](https://github.com/milins369) |

*Built with care to help people with asthma breathe with greater confidence and peace of mind.*

</div>
