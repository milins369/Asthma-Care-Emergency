# Aerion Medication Alarm Scheduler — Configuration & React Native Guide

Stateless, database-free, Firebase-free Python backend for medication and inhaler alarms using **Amazon EventBridge Scheduler** (`aerion_quick_api.py`) and an **AWS Lambda Push Notification Dispatcher** (`medication_scheduler.py`).

---

## 1. Environment Variables

### `aerion_quick_api.py` (FastAPI API)

| Variable | Required | Default | Description |
|---|---|---|---|
| `AWS_REGION` | No | `ap-southeast-2` | AWS region for EventBridge Scheduler (`boto3.client("scheduler")`). |
| `SCHEDULE_GROUP` | No | `aerion-medication-reminders` | EventBridge Scheduler group storing daily dose, expiry, and test schedules. |
| `REMINDER_LAMBDA_ARN` | **Yes** | *(none)* | ARN of the deployed `medication_scheduler.py` AWS Lambda function. |
| `SCHEDULER_ROLE_ARN` | **Yes** | *(none)* | ARN of the IAM role allowing EventBridge Scheduler to invoke `REMINDER_LAMBDA_ARN`. |
| `AERION_CORS_ORIGINS` | No | `http://localhost:8081,http://127.0.0.1:8081,http://localhost:19006,http://127.0.0.1:19006` | Comma-separated origins allowed for Expo / React Native Web development. |
| `HOST` | No | `127.0.0.1` | Server bind host when running `aerion_quick_api.py` directly. |
| `PORT` | No | `8000` | Server bind port when running `aerion_quick_api.py` directly. |

> **Health endpoint note:** `GET /health` returns HTTP `200` without requiring `REMINDER_LAMBDA_ARN` or `SCHEDULER_ROLE_ARN`. All alarm creation/cancellation endpoints (`/test-alarm`, `/reminders`, `/schedules`) validate these variables and return HTTP `500` if any are unset, empty, or placeholder text.

---

### `medication_scheduler.py` (AWS Lambda Dispatcher)

| Variable | Required | Default | Description |
|---|---|---|---|
| `PUSH_PROVIDER` | No | `expo` | Active push provider: `expo`, `sns`, `webhook`, or `dry_run`. |
| `EXPO_PUSH_URL` | No (when `expo`) | `https://exp.host/--/api/v2/push/send` | Expo Push API endpoint URL. |
| `EXPO_ACCESS_TOKEN` | No | *(empty)* | Optional Expo Bearer access token if enhanced push security is enabled. |
| `SNS_PLATFORM_APPLICATION_ARN` | Conditional (when `sns`) | *(none)* | Amazon SNS Platform Application ARN for registering mobile device tokens (not needed if `device_token` is already an SNS Endpoint ARN). |
| `SNS_TOPIC_ARN` | Conditional (when `sns`) | *(none)* | Fallback Amazon SNS Topic ARN when `SNS_PLATFORM_APPLICATION_ARN` is unset. |
| `AWS_REGION` | No | `ap-southeast-2` | AWS region used by the `sns` provider. |
| `PUSH_WEBHOOK_URL` | **Yes** (when `webhook`) | *(none)* | HTTPS endpoint of a custom push relay / gateway. |
| `PUSH_WEBHOOK_AUTH_TOKEN` | No | *(empty)* | Optional Bearer token sent in `Authorization` header to `PUSH_WEBHOOK_URL`. |

---

## 2. Endpoints & React Native Payloads

- `GET /health` — Health check (`200 OK`)
- `POST /test-alarm` — Schedules a one-time EventBridge test alarm 2 minutes in the future (`ActionAfterCompletion="DELETE"`, `FlexibleTimeWindow={"Mode": "OFF"}`)
  ```json
  {
    "medication_name": "Salbutamol Inhaler",
    "dosage": "2 puffs",
    "timezone": "Asia/Kolkata",
    "device_token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"
  }
  ```
- `POST /reminders` — Creates `N` recurring daily `cron(M H * * ? *)` schedules (1–12 unique `HH:MM` intake times sorted ascending, expiring at `23:59:59` local time on `expiry_date` converted to UTC) plus `1` one-time expiry `at(...)` schedule at `09:00` local time (or `+2 min` if already past `09:00` on today's expiry date). Returns `schedule_names` (`N + 1` items) so the React Native app can store them locally (e.g. AsyncStorage / SecureStore) for later cancellation.
  ```json
  {
    "medication_name": "Budesonide Inhaler",
    "dosage": "200 mcg (1 puff)",
    "timezone": "Asia/Kolkata",
    "device_token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
    "intake_times": ["08:00", "20:00"],
    "expiry_date": "2027-06-30"
  }
  ```
- `DELETE /schedules` — Cancels schedules by name. Accepts either a JSON array `["aerion-dose-..."]` or `{"schedule_names": ["aerion-dose-..."]}` and returns `{"deleted": [...], "not_found": [...]}` with duplicates collapsed.

---

## 3. Removed Firebase & Database Items (Iteration Delivery Notes)

Per the requirement to run completely database-free and remove all Firebase details:

1. **Removed Firebase Cloud Messaging (FCM) auth & imports from `medication_scheduler.py`:**
   - Removed `google.oauth2.service_account` and `google.auth.transport.requests.Request`
   - Removed `FCM_SCOPE` and `get_firebase_access_token()`
   - Removed `FIREBASE_SERVICE_ACCOUNT_JSON` and `FIREBASE_PROJECT_ID` environment variable dependencies
   - Removed FCM HTTP v1 URL (`fcm.googleapis.com/v1/...`), FCM payload envelope, and `firebase_response` output field
   - Replaced `fcm_token` with provider-agnostic `device_token`
2. **Removed Firebase/FCM metadata and field naming from `aerion_quick_api.py`:**
   - Replaced `fcm_token` request/payload field with `device_token`
   - Removed `"Firebase"` / `"FCM"` references from FastAPI metadata, `/health`, and `/test-alarm` responses
3. **Database-free verification:**
   - Confirmed zero SQL, ORM, Firestore, DynamoDB, or file-backed database code in `aerion_quick_api.py` and `medication_scheduler.py`. All schedule state lives solely in Amazon EventBridge Scheduler.

---

## 4. Running Locally

Run unit/integration verification tests:
```powershell
.\.venv\Scripts\python.exe -m unittest test_medication_alarm.py -v
```

Run end-to-end local simulation demo (exercises API -> simulated EventBridge -> Lambda dispatcher -> simulated push delivery):
```powershell
.\.venv\Scripts\python.exe local_demo.py
```

Start the local simulator HTTP server on `http://127.0.0.1:8000` for React Native testing without AWS credentials:
```powershell
.\.venv\Scripts\python.exe local_demo.py --serve
```
