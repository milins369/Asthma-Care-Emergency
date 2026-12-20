"""Aerion complete historical patient report API.

Reads all records for one patient from two DynamoDB tables, builds a factual
summary, and asks Amazon Bedrock to write a concise, supportive paragraph-style
report. No PDF or S3 output is created.
"""

from __future__ import annotations

import hmac
import json
import logging
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import Depends, FastAPI, Header, HTTPException
from boto3.dynamodb.conditions import Key
from dotenv import load_dotenv
from pydantic import BaseModel, Field

load_dotenv()

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("aerion-report-engine")

AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")
ACTIVITIES_TABLE = os.getenv("ACTIVITIES_TABLE", "AerionPatientActivities")
WEARABLE_TABLE = os.getenv("WEARABLE_TABLE", "Aerion_Wearable_Alerts")
BEDROCK_MODEL_ID = os.getenv("BEDROCK_MODEL_ID", "").strip()
REPORT_API_KEY = os.getenv("REPORT_API_KEY", "").strip()
MAX_SYMPTOM_TEXT_CHARS = int(os.getenv("MAX_SYMPTOM_TEXT_CHARS", "12000"))

if not BEDROCK_MODEL_ID:
    logger.warning("BEDROCK_MODEL_ID is not configured. Report generation will fail until set.")
if not REPORT_API_KEY:
    logger.warning("REPORT_API_KEY is not configured. API requests will be rejected until set.")

boto_config = Config(retries={"max_attempts": 8, "mode": "standard"}, read_timeout=120, connect_timeout=10)
dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION, config=boto_config)
bedrock = boto3.client("bedrock-runtime", region_name=AWS_REGION, config=boto_config)
activities_table = dynamodb.Table(ACTIVITIES_TABLE)
wearable_table = dynamodb.Table(WEARABLE_TABLE)

app = FastAPI(
    title="Aerion Patient Report API",
    version="1.0.0",
    description="Generates concise, supportive historical reports from Aerion DynamoDB records.",
)


class ReportRequest(BaseModel):
    patient_id: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")


class ReportResponse(BaseModel):
    patient_id: str
    report_type: str = "complete_historical"
    generated_at: str
    data_coverage: dict[str, Any]
    report: str
    disclaimer: str


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Basic service-key gate. Replace/augment with user-to-patient authorization before production."""
    if not REPORT_API_KEY or not x_api_key or not hmac.compare_digest(x_api_key, REPORT_API_KEY):
        raise HTTPException(status_code=401, detail="Unauthorized")


def _json_safe(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_json_safe(v) for v in value]
    return value


def query_all_activities(patient_id: str) -> list[dict[str, Any]]:
    """Query every activity record, following LastEvaluatedKey until exhausted."""
    items: list[dict[str, Any]] = []
    kwargs: dict[str, Any] = {
        "KeyConditionExpression": Key("PK").eq(f"PATIENT#{patient_id}"),
        "ConsistentRead": False,
    }
    while True:
        response = activities_table.query(**kwargs)
        items.extend(_json_safe(response.get("Items", [])))
        last_key = response.get("LastEvaluatedKey")
        if not last_key:
            break
        kwargs["ExclusiveStartKey"] = last_key
    return items


def query_all_wearable_alerts(patient_id: str) -> list[dict[str, Any]]:
    """Query every wearable alert, following LastEvaluatedKey until exhausted."""
    items: list[dict[str, Any]] = []
    kwargs: dict[str, Any] = {
        "KeyConditionExpression": Key("patient_id").eq(patient_id),
        "ConsistentRead": False,
    }
    while True:
        response = wearable_table.query(**kwargs)
        items.extend(_json_safe(response.get("Items", [])))
        last_key = response.get("LastEvaluatedKey")
        if not last_key:
            break
        kwargs["ExclusiveStartKey"] = last_key
    return items


def _parse_dt(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    # Wearable sort keys may have an appended #event-id; stored_at is preferred.
    candidate = value.split("#", 1)[0]
    try:
        parsed = datetime.fromisoformat(candidate.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _date_range(values: list[Any]) -> dict[str, str | None]:
    parsed = [dt for value in values if (dt := _parse_dt(value)) is not None]
    if not parsed:
        return {"first": None, "last": None}
    return {"first": min(parsed).isoformat(), "last": max(parsed).isoformat()}


def build_patient_summary(patient_id: str, activities: list[dict[str, Any]], alerts: list[dict[str, Any]]) -> dict[str, Any]:
    activity_types = Counter(str(x.get("activity_type", "UNKNOWN")).upper() for x in activities)
    activity_statuses = Counter()
    chatbot_topics = Counter()
    chatbot_questions: list[str] = []
    symptom_statements: list[str] = []
    meditation_records = 0

    for item in activities:
        data = item.get("data") or {}
        if not isinstance(data, dict):
            data = {}
        status = data.get("status") or data.get("answer_status")
        if status:
            activity_statuses[str(status).upper()] += 1
        topic = data.get("topic")
        if topic:
            chatbot_topics[str(topic)] += 1
        question = data.get("question")
        if isinstance(question, str) and question.strip():
            chatbot_questions.append(question.strip())
        activity_type = str(item.get("activity_type", "")).upper()
        if "MEDIT" in activity_type:
            meditation_records += 1
        # Include voice transcriptions and explicit symptom/description fields only.
        for key in ("transcription", "symptom", "symptoms", "description"):
            text_value = data.get(key)
            if isinstance(text_value, str) and text_value.strip():
                symptom_statements.append(text_value.strip())

    # Deduplicate repeated text without discarding distinct reports.
    symptom_statements = list(dict.fromkeys(symptom_statements))
    chatbot_questions = list(dict.fromkeys(chatbot_questions))
    combined_symptom_text = "\n".join(f"- {s}" for s in symptom_statements)
    if len(combined_symptom_text) > MAX_SYMPTOM_TEXT_CHARS:
        combined_symptom_text = combined_symptom_text[:MAX_SYMPTOM_TEXT_CHARS] + "\n[Further text omitted due to report input limit.]"

    alert_types = Counter(str(x.get("event_type", "UNKNOWN")).upper() for x in alerts)
    alert_severities = Counter(str(x.get("severity", "UNSPECIFIED")).upper() for x in alerts)
    alert_parameters = Counter(str(x.get("parameter", "UNKNOWN")).lower() for x in alerts)
    devices = Counter(str(x.get("device", x.get("device_model", "Unknown device"))) for x in alerts)
    numeric_by_parameter: dict[str, list[float]] = defaultdict(list)
    for alert in alerts:
        parameter = str(alert.get("parameter", "unknown")).lower()
        value = alert.get("measured_value")
        try:
            numeric_by_parameter[parameter].append(float(value))
        except (TypeError, ValueError):
            pass

    wearable_stats: dict[str, Any] = {}
    for parameter, values in numeric_by_parameter.items():
        wearable_stats[parameter] = {
            "recorded_alert_value_count": len(values),
            "minimum_alert_value": min(values),
            "maximum_alert_value": max(values),
            "average_alert_value": round(sum(values) / len(values), 2),
            "note": "Statistics describe values attached to alert events, not continuous daily measurements.",
        }

    activity_dates = [x.get("timestamp") or x.get("date") for x in activities]
    alert_dates = [x.get("stored_at") or x.get("event_timestamp") for x in alerts]

    return {
        "patient_id": patient_id,
        "activity_records_found": len(activities),
        "wearable_alert_records_found": len(alerts),
        "activity_date_range": _date_range(activity_dates),
        "wearable_date_range": _date_range(alert_dates),
        "activity_types": dict(activity_types),
        "recorded_activity_statuses": dict(activity_statuses),
        "chatbot_topics": dict(chatbot_topics),
        "chatbot_question_examples": chatbot_questions[-30:],
        "patient_reported_symptom_statements": combined_symptom_text,
        "meditation_activity_records": meditation_records,
        "wearable_alert_types": dict(alert_types),
        "wearable_alert_severities": dict(alert_severities),
        "wearable_parameters": dict(alert_parameters),
        "wearable_devices_seen_in_alerts": dict(devices),
        "wearable_alert_value_statistics": wearable_stats,
        "wearable_data_note": (
            "No wearable alert records were found for this patient. The report must still be generated from available activity records."
            if not alerts else
            "Only stored alert events are available from the wearable table. Do not describe these as continuous readings or infer normal readings between alerts."
        ),
        "data_quality_notes": [
            "Absence of a record does not prove that an activity was not completed.",
            "Medication analysis and breathing-exercise analysis are intentionally excluded from this report.",
            "Meditation can only be discussed if corresponding activity records exist.",
            "Do not infer medical diagnoses or psychological conditions from chatbot or voice content.",
        ],
    }


SYSTEM_PROMPT = """You are Aerion, a compassionate asthma-support and general wellness report writer.
Write a concise, personalised report in natural paragraph format (normally 3 to 5 short paragraphs). Do not create a long report, numbered sections, headings, tables, or bullet lists.

Use only the patient data supplied. Be honest about missing or limited data. If the smartwatch is switched off, disconnected, or has no stored alert records, do not treat that as a failure and do not stop report generation. Briefly say wearable information was unavailable or limited for the recorded period, then base the report on the activity records that are available.

Include, when supported by records: a brief overview of recorded engagement and asthma-related questions; patient-reported symptoms clearly labelled as patient-reported and not verified diagnoses; wearable alert patterns with cautious wording; any recorded meditation activity; genuine positive achievements; one or two kind, realistic opportunities for improvement; and practical, broadly safe quality-of-life encouragement. Celebrate learning, asking questions, self-awareness, consistency, and proactive monitoring when the records support it. Do not invent wins or claim improvement without comparison data.

Do NOT include medication analysis or breathing-exercise analysis. Do not recommend starting, stopping, or changing medication. Do not diagnose, interpret an alert as a diagnosis, or give emergency triage. Do not infer anxiety, depression, personality, motivation, or mental state from voice/chat text or wearable data. Do not shame, blame, frighten, or judge the patient. Never imply that missing records mean the patient did nothing. Do not overstate what alert-only wearable data can establish. Avoid generic medical advice; keep encouragement supportive and actionable.

If patient-reported text mentions breathing difficulty or another potentially urgent symptom, neutrally encourage the patient to follow their clinician-provided asthma action plan and seek appropriate medical help if symptoms are severe, worsening, or urgent. Do not attempt to diagnose.

End with a warm, brief encouraging message. Make clear that this is an informational wellness summary, not a medical diagnosis or substitute for a clinician."""


def generate_report(summary: dict[str, Any]) -> str:
    if not BEDROCK_MODEL_ID:
        raise RuntimeError("BEDROCK_MODEL_ID is missing. Set it in your .env file.")
    response = bedrock.converse(
        modelId=BEDROCK_MODEL_ID,
        system=[{"text": SYSTEM_PROMPT}],
        messages=[{
            "role": "user",
            "content": [{
                "text": "Write the patient's complete historical Aerion report using this data. Return only the report paragraphs, without JSON or markdown.\n\n"
                        + json.dumps(summary, ensure_ascii=False, separators=(",", ":"))
            }],
        }],
        inferenceConfig={"maxTokens": 1200, "temperature": 0.4, "topP": 0.9},
    )
    blocks = response.get("output", {}).get("message", {}).get("content", [])
    report = "\n\n".join(block["text"] for block in blocks if isinstance(block, dict) and "text" in block).strip()
    if not report:
        raise RuntimeError("Amazon Bedrock returned an empty report.")
    return report


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "aerion-report-engine"}


@app.post("/reports/complete", response_model=ReportResponse, dependencies=[Depends(require_api_key)])
def create_complete_report(request: ReportRequest) -> ReportResponse:
    patient_id = request.patient_id.strip()
    try:
        activities = query_all_activities(patient_id)
        alerts = query_all_wearable_alerts(patient_id)
        summary = build_patient_summary(patient_id, activities, alerts)
        report = generate_report(summary)
        return ReportResponse(
            patient_id=patient_id,
            generated_at=datetime.now(timezone.utc).isoformat(),
            data_coverage={
                "activity_records": len(activities),
                "wearable_alert_records": len(alerts),
                "wearable_data_available": bool(alerts),
                "activity_date_range": summary["activity_date_range"],
                "wearable_date_range": summary["wearable_date_range"],
            },
            report=report,
            disclaimer="Informational wellness summary only; not a medical diagnosis or a substitute for advice from a qualified clinician.",
        )
    except (ClientError, BotoCoreError) as exc:
        logger.exception("AWS operation failed while generating report")
        raise HTTPException(status_code=502, detail="An AWS data or Bedrock service request failed. Check server logs and IAM permissions.") from exc
    except RuntimeError as exc:
        logger.exception("Report generation configuration or response error")
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected report generation failure")
        raise HTTPException(status_code=500, detail="Report generation failed. Check server logs.") from exc
