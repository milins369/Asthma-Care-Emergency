# Aerion Complete Historical Report Engine

This service reads all records for a patient from:
- `AerionPatientActivities` using `PK = PATIENT#<patient_id>`
- `Aerion_Wearable_Alerts` using `patient_id = <patient_id>`

It follows DynamoDB pagination and generates a short, supportive paragraph-style report with Amazon Bedrock. It does not generate a PDF and does not write to S3. If no wearable alert records exist (for example, the watch is switched off), the report is still generated from available activity records.

## Install

```powershell
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `.env` and set `BEDROCK_MODEL_ID` to a model ID enabled in your AWS Bedrock account in `ap-southeast-2`. Set a strong `REPORT_API_KEY`.

The service uses the AWS credentials already configured for the process (for local development, your AWS CLI profile/credentials). Do not hardcode AWS access keys in the code or `.env`.

## Run

```powershell
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

## Request

```powershell
$headers = @{ "x-api-key" = "YOUR_REPORT_API_KEY" }
$body = @{ patient_id = "123456" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/reports/complete" -Headers $headers -ContentType "application/json" -Body $body
```

Health check: `GET http://127.0.0.1:8000/health`

## IAM permissions

The runtime identity needs `dynamodb:Query` on both table ARNs and `bedrock:InvokeModel` on the selected foundation-model/inference-profile resource. Add only the resources actually used.

## Security before production

The `x-api-key` is a service-level gate, not patient-level authorization. Before exposing this endpoint to users, authenticate each user and enforce a server-side mapping that proves the caller is allowed to access the requested patient ID. Never rely on a patient ID alone as authorization. Use HTTPS, keep the API key server-side, restrict CORS, and avoid logging patient content.

## Data interpretation

The wearable table currently contains alert events, not continuous smartwatch samples. Report statistics therefore describe values attached to alert events only. The service does not infer normal readings between alerts. No medication analysis or breathing-exercise analysis is requested or generated. Meditation is only mentioned if activity records support it.
