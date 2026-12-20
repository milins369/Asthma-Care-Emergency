"""FastAPI backend for Aerion medication and inhaler reminder alarms.

Manages daily intake alarms, medicine expiry alerts, and one-time test alarms
using Amazon EventBridge Scheduler, ready for integration with the React Native
mobile app. Intentionally stateless and free of any database integration.
"""

from __future__ import annotations

import json
import os
import re
import uuid
from datetime import date, datetime, time, timedelta, timezone as utc_timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import boto3
import uvicorn
from botocore.exceptions import ClientError
from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator


# ==========================================
# AWS CONFIGURATION & DEFAULTS
# ==========================================

DEFAULT_AWS_REGION = "ap-southeast-2"
DEFAULT_SCHEDULE_GROUP = "aerion-medication-reminders"
DEFAULT_CORS_ORIGINS = (
    "http://localhost:8081,http://127.0.0.1:8081,"
    "http://localhost:19006,http://127.0.0.1:19006"
)

_PLACEHOLDER_MARKERS = (
    "paste_your_",
    "your_reminder",
    "your_scheduler",
    "placeholder",
    "change_me",
    "replace_me",
    "todo",
    "<",
    ">",
)

_custom_scheduler_client: Any = None


def get_aws_region() -> str:
    """Return the configured AWS region or its documented default."""
    return os.getenv("AWS_REGION", "").strip() or DEFAULT_AWS_REGION


def get_schedule_group() -> str:
    """Return the configured EventBridge schedule group or its default."""
    return os.getenv("SCHEDULE_GROUP", "").strip() or DEFAULT_SCHEDULE_GROUP


def get_lambda_arn() -> str:
    """Return the configured reminder Lambda ARN from the environment."""
    return os.getenv("REMINDER_LAMBDA_ARN", "").strip()


def get_scheduler_role_arn() -> str:
    """Return the configured EventBridge Scheduler IAM role ARN."""
    return os.getenv("SCHEDULER_ROLE_ARN", "").strip()


def configure_scheduler_client(client: Any = None) -> None:
    """Inject a custom scheduler client (used for tests or local dry-run demos)."""
    global _custom_scheduler_client
    _custom_scheduler_client = client


def get_scheduler_client() -> Any:
    """Return the active EventBridge Scheduler client."""
    if _custom_scheduler_client is not None:
        return _custom_scheduler_client
    return boto3.client("scheduler", region_name=get_aws_region())


def _is_missing_or_placeholder(value: str) -> bool:
    """Return True if an environment value is empty or contains placeholder text."""
    if not value:
        return True
    lowered = value.lower()
    return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def check_aws_config() -> tuple[str, str]:
    """Validate required AWS EventBridge configuration and return target ARNs."""
    lambda_arn = get_lambda_arn()
    role_arn = get_scheduler_role_arn()

    missing: list[str] = []
    if _is_missing_or_placeholder(lambda_arn):
        missing.append("REMINDER_LAMBDA_ARN")
    if _is_missing_or_placeholder(role_arn):
        missing.append("SCHEDULER_ROLE_ARN")

    if missing:
        raise HTTPException(
            status_code=500,
            detail=(
                "Missing or placeholder AWS configuration: "
                f"{', '.join(missing)}. Configure these environment variables first."
            ),
        )

    return lambda_arn, role_arn


# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title="Aerion Medication Alarms",
    description=(
        "Stateless Python backend for Aerion medication and inhaler alarms "
        "powered by Amazon EventBridge Scheduler and provider-agnostic push notifications."
    ),
    version="3.0",
)

_cors_origins = [
    origin.strip()
    for origin in os.getenv("AERION_CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """Convert FastAPI/Pydantic validation errors to mobile-friendly HTTP 400 JSON."""
    messages: list[str] = []
    for err in exc.errors():
        loc_parts = [
            str(part)
            for part in err.get("loc", ())
            if part not in ("body", "__root__")
        ]
        field_name = ".".join(loc_parts) if loc_parts else "request"
        raw_msg = str(err.get("msg", "Invalid value.")).removeprefix("Value error, ")
        messages.append(f"{field_name}: {raw_msg}")

    detail = "; ".join(messages) if messages else "Invalid request payload."
    return JSONResponse(status_code=400, content={"detail": detail})


# ==========================================
# REQUEST VALIDATION
# ==========================================

def _validate_non_empty_text(value: Any, field_name: str) -> str:
    """Ensure a string field is non-empty, not whitespace-only, and <= 100 chars."""
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string.")
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be empty or whitespace-only.")
    if len(cleaned) > 100:
        raise ValueError(f"{field_name} must be at most 100 characters.")
    return cleaned


class DeviceRequest(BaseModel):
    """Payload required to schedule a medication test alarm."""

    medication_name: str = Field(
        ...,
        description="Medicine or inhaler name (1 to 100 characters).",
    )
    dosage: str = Field(
        ...,
        description="Dosage instructions (1 to 100 characters).",
    )
    timezone: str = Field(
        default="Asia/Kolkata",
        description="Valid IANA timezone name.",
    )
    device_token: str = Field(
        ...,
        description="Patient mobile push registration token (minimum 20 characters).",
    )

    @field_validator("medication_name", mode="before")
    @classmethod
    def validate_medication_name(cls, value: Any) -> str:
        return _validate_non_empty_text(value, "medication_name")

    @field_validator("dosage", mode="before")
    @classmethod
    def validate_dosage(cls, value: Any) -> str:
        return _validate_non_empty_text(value, "dosage")

    @field_validator("timezone", mode="before")
    @classmethod
    def validate_timezone(cls, value: Any) -> str:
        if not isinstance(value, str):
            raise ValueError("timezone must be a valid IANA timezone string.")
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("timezone must not be empty.")
        try:
            ZoneInfo(cleaned)
        except (ZoneInfoNotFoundError, ValueError, KeyError) as exc:
            raise ValueError(
                f"Invalid timezone '{cleaned}'. Example: Asia/Kolkata"
            ) from exc
        return cleaned

    @field_validator("device_token", mode="before")
    @classmethod
    def validate_device_token(cls, value: Any) -> str:
        if not isinstance(value, str):
            raise ValueError("device_token must be a string.")
        cleaned = value.strip()
        if len(cleaned) < 20:
            raise ValueError(
                "device_token must be at least 20 characters after trimming whitespace."
            )
        return cleaned


class ReminderRequest(DeviceRequest):
    """Payload required to register daily intake alarms and an expiry alert."""

    intake_times: list[str] = Field(
        ...,
        description="1 to 12 unique daily intake times in 24-hour HH:MM format.",
    )
    expiry_date: date = Field(
        ...,
        description="Medication expiry date in YYYY-MM-DD format.",
    )

    @field_validator("intake_times")
    @classmethod
    def validate_times(cls, values: list[str]) -> list[str]:
        if not (1 <= len(values) <= 12):
            raise ValueError("Between 1 and 12 intake times are required.")

        for value in values:
            if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value):
                raise ValueError(
                    f"Invalid intake time '{value}'. Use 24-hour HH:MM format."
                )

        if len(set(values)) != len(values):
            raise ValueError("Duplicate intake times are not allowed.")

        return sorted(values)

    @field_validator("expiry_date", mode="before")
    @classmethod
    def validate_expiry_date_format(cls, value: Any) -> date:
        if isinstance(value, date) and not isinstance(value, datetime):
            return value
        if isinstance(value, str):
            cleaned = value.strip()
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", cleaned):
                raise ValueError(
                    f"Invalid expiry_date '{value}'. Use YYYY-MM-DD format."
                )
            try:
                return date.fromisoformat(cleaned)
            except ValueError as exc:
                raise ValueError(
                    f"Invalid expiry_date '{value}'. Use a valid YYYY-MM-DD date."
                ) from exc
        raise ValueError(f"Invalid expiry_date '{value}'. Use YYYY-MM-DD format.")


class CancelSchedulesRequest(BaseModel):
    """Optional object wrapper accepted alongside raw JSON lists on cancellation."""

    schedule_names: list[str]


# ==========================================
# EVENTBRIDGE HELPERS
# ==========================================

def create_target(
    payload: dict[str, Any],
    lambda_arn: str,
    role_arn: str,
) -> dict[str, Any]:
    """Build an EventBridge Scheduler target definition invoking the Lambda dispatcher."""
    return {
        "Arn": lambda_arn,
        "RoleArn": role_arn,
        "Input": json.dumps(payload),
        "RetryPolicy": {
            "MaximumRetryAttempts": 2,
            "MaximumEventAgeInSeconds": 3600,
        },
    }


def _is_not_found_error(exc: Exception, scheduler: Any) -> bool:
    """Detect EventBridge ResourceNotFoundException across real boto3 and test stubs."""
    exceptions_ns = getattr(scheduler, "exceptions", None)
    not_found_cls = getattr(exceptions_ns, "ResourceNotFoundException", None)
    if isinstance(not_found_cls, type) and isinstance(exc, not_found_cls):
        return True
    if isinstance(exc, ClientError):
        return exc.response.get("Error", {}).get("Code") == "ResourceNotFoundException"
    return type(exc).__name__ == "ResourceNotFoundException"


def _rollback_created_schedules(
    scheduler: Any,
    schedule_group: str,
    created_schedules: list[str],
) -> tuple[int, int]:
    """Attempt one deletion per created schedule, continuing past individual failures."""
    deleted_count = 0
    failed_count = 0

    for name in created_schedules:
        try:
            scheduler.delete_schedule(Name=name, GroupName=schedule_group)
            deleted_count += 1
        except Exception:
            failed_count += 1

    return deleted_count, failed_count


# ==========================================
# STATUS & HEALTH ENDPOINTS
# ==========================================

@app.get("/")
def root() -> dict[str, str]:
    """Basic service metadata endpoint."""
    return {
        "status": "ok",
        "service": "Aerion Medication Alarm API",
        "docs": "/docs",
    }


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness endpoint requiring no AWS or push provider credentials."""
    return {
        "status": "ok",
        "service": "Aerion EventBridge Medication Alarm API",
    }


# ==========================================
# TEST NOTIFICATION
# ==========================================

@app.post("/test-alarm")
def test_alarm(request: DeviceRequest) -> dict[str, Any]:
    """Create a one-time EventBridge test alarm firing in exactly 2 minutes."""
    lambda_arn, role_arn = check_aws_config()
    scheduler = get_scheduler_client()
    schedule_group = get_schedule_group()

    current_time = datetime.now(ZoneInfo(request.timezone))
    trigger_time = current_time + timedelta(minutes=2)
    schedule_name = f"aerion-test-{uuid.uuid4().hex[:20]}"

    payload = {
        "notification_type": "test",
        "medication_id": f"test-{uuid.uuid4().hex[:12]}",
        "medication_name": request.medication_name,
        "dosage": request.dosage,
        "device_token": request.device_token,
    }

    try:
        scheduler.create_schedule(
            Name=schedule_name,
            GroupName=schedule_group,
            ScheduleExpression=f"at({trigger_time.strftime('%Y-%m-%dT%H:%M:%S')})",
            ScheduleExpressionTimezone=request.timezone,
            FlexibleTimeWindow={"Mode": "OFF"},
            ActionAfterCompletion="DELETE",
            Target=create_target(payload, lambda_arn=lambda_arn, role_arn=role_arn),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"EventBridge schedule creation failed: {exc}",
        ) from exc

    return {
        "created": True,
        "schedule_name": schedule_name,
        "expected_local_trigger": trigger_time.isoformat(),
        "notification_path": "EventBridge Scheduler -> Python Lambda -> Push Notification Service",
    }


# ==========================================
# CREATE MEDICATION REMINDERS
# ==========================================

@app.post("/reminders")
def create_reminders(request: ReminderRequest) -> dict[str, Any]:
    """Register daily intake schedules and an expiry alert in Amazon EventBridge."""
    tz = ZoneInfo(request.timezone)
    now = datetime.now(tz)

    if request.expiry_date < now.date():
        raise HTTPException(
            status_code=400,
            detail=(
                f"Medicine expiry_date ({request.expiry_date.isoformat()}) "
                f"is in the past for timezone {request.timezone}."
            ),
        )

    lambda_arn, role_arn = check_aws_config()
    scheduler = get_scheduler_client()
    schedule_group = get_schedule_group()

    reminder_id = uuid.uuid4().hex
    created_schedules: list[str] = []

    # Stop recurring daily reminders at 23:59:59 local time on the expiry date.
    expiry_end_local = datetime.combine(
        request.expiry_date,
        time(23, 59, 59),
        tzinfo=tz,
    )
    expiry_end_utc = expiry_end_local.astimezone(utc_timezone.utc)

    expiry_notification_time = datetime.combine(
        request.expiry_date,
        time(9, 0),
        tzinfo=tz,
    )
    if expiry_notification_time <= now:
        expiry_notification_time = now + timedelta(minutes=2)

    try:
        # Daily medication dose alarms (created in ascending time-of-day order).
        for index, intake_time in enumerate(request.intake_times, start=1):
            hour, minute = map(int, intake_time.split(":"))
            schedule_name = f"aerion-dose-{reminder_id[:16]}-{index}"
            payload = {
                "notification_type": "medication",
                "medication_id": reminder_id,
                "medication_name": request.medication_name,
                "dosage": request.dosage,
                "scheduled_time": intake_time,
                "expiry_date": request.expiry_date.isoformat(),
                "device_token": request.device_token,
            }

            scheduler.create_schedule(
                Name=schedule_name,
                GroupName=schedule_group,
                ScheduleExpression=f"cron({minute} {hour} * * ? *)",
                ScheduleExpressionTimezone=request.timezone,
                EndDate=expiry_end_utc,
                FlexibleTimeWindow={"Mode": "OFF"},
                Target=create_target(payload, lambda_arn=lambda_arn, role_arn=role_arn),
            )
            created_schedules.append(schedule_name)

        # One-time expiry alarm on the expiry date.
        expiry_name = f"aerion-expiry-{reminder_id[:16]}"
        expiry_payload = {
            "notification_type": "expiry",
            "medication_id": reminder_id,
            "medication_name": request.medication_name,
            "dosage": request.dosage,
            "expiry_date": request.expiry_date.isoformat(),
            "device_token": request.device_token,
        }

        scheduler.create_schedule(
            Name=expiry_name,
            GroupName=schedule_group,
            ScheduleExpression=(
                f"at({expiry_notification_time.strftime('%Y-%m-%dT%H:%M:%S')})"
            ),
            ScheduleExpressionTimezone=request.timezone,
            FlexibleTimeWindow={"Mode": "OFF"},
            ActionAfterCompletion="DELETE",
            Target=create_target(
                expiry_payload,
                lambda_arn=lambda_arn,
                role_arn=role_arn,
            ),
        )
        created_schedules.append(expiry_name)

    except Exception as exc:
        deleted_count, failed_count = _rollback_created_schedules(
            scheduler=scheduler,
            schedule_group=schedule_group,
            created_schedules=created_schedules,
        )
        raise HTTPException(
            status_code=502,
            detail=(
                f"Scheduling failed: {exc}. "
                f"Rollback summary: {deleted_count} deleted, "
                f"{failed_count} deletion(s) failed."
            ),
        ) from exc

    return {
        "created": True,
        "reminder_id": reminder_id,
        "schedule_names": created_schedules,
        "daily_dose_alarms": len(request.intake_times),
        "expiry_alarm": expiry_notification_time.isoformat(),
        "message": "Daily medication and expiry alarms created.",
    }


# ==========================================
# CANCEL MEDICATION SCHEDULES
# ==========================================

@app.delete("/schedules")
def cancel_schedules(
    payload: list[str] | CancelSchedulesRequest = Body(...),
) -> dict[str, list[str]]:
    """Cancel one or more EventBridge schedules by name without requiring a database."""
    raw_names = (
        payload.schedule_names
        if isinstance(payload, CancelSchedulesRequest)
        else payload
    )

    if not raw_names:
        raise HTTPException(
            status_code=400,
            detail="Schedule names are required.",
        )

    cleaned_names: list[str] = []
    for name in raw_names:
        stripped = name.strip() if isinstance(name, str) else ""
        if not stripped:
            raise HTTPException(
                status_code=400,
                detail="Schedule names must not contain empty or blank strings.",
            )
        cleaned_names.append(stripped)

    unique_names = list(dict.fromkeys(cleaned_names))

    # Validate AWS config before making any EventBridge call.
    check_aws_config()
    scheduler = get_scheduler_client()
    schedule_group = get_schedule_group()

    deleted: list[str] = []
    not_found: list[str] = []

    for name in unique_names:
        try:
            scheduler.delete_schedule(Name=name, GroupName=schedule_group)
            deleted.append(name)
        except Exception as exc:
            if _is_not_found_error(exc, scheduler):
                not_found.append(name)
            else:
                raise HTTPException(
                    status_code=502,
                    detail=f"Schedule deletion failed for '{name}': {exc}",
                ) from exc

    return {
        "deleted": deleted,
        "not_found": not_found,
    }


# ==========================================
# START SERVER
# ==========================================

if __name__ == "__main__":
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host=host, port=port)
