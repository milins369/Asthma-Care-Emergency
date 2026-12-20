"""Shared DynamoDB activity writer for Aerion."""
from __future__ import annotations

import os
import re
import uuid
from datetime import datetime
from typing import Any, Dict, Optional

import boto3

TABLE_NAME = os.getenv("AERION_DYNAMODB_TABLE", "AerionPatientActivities")
AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")

ALLOWED_ACTIVITY_TYPES = {
    "CHATBOT",
    "VOICE",
    "MEDICATION_DAILY_STATUS",
    "BREATHWORK_DAILY_STATUS",
}


def validate_patient_id(patient_id: str) -> str:
    value = str(patient_id).strip()
    if not re.fullmatch(r"\d{6}", value):
        raise ValueError("patient_id must be exactly 6 digits")
    return value


def record_activity(
    patient_id: str,
    activity_type: str,
    data: Dict[str, Any],
    *,
    activity_id: Optional[str] = None,
    timestamp: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Write one item using AerionPatientActivities' existing PK/SK schema."""

    patient_id = validate_patient_id(patient_id)
    activity_type = activity_type.strip().upper()

    if activity_type not in ALLOWED_ACTIVITY_TYPES:
        raise ValueError(
            f"Unsupported activity_type. Allowed: {sorted(ALLOWED_ACTIVITY_TYPES)}"
        )

    if not isinstance(data, dict):
        raise ValueError("data must be a dictionary")

    if activity_type in {
        "MEDICATION_DAILY_STATUS",
        "BREATHWORK_DAILY_STATUS",
    }:
        if not isinstance(data.get("completed"), bool):
            raise ValueError(
                "Daily status activities require data={'completed': True or False}"
            )

    now = timestamp or datetime.now().astimezone()
    activity_id = activity_id or str(uuid.uuid4())

    stamp = now.isoformat(timespec="microseconds")

    item = {
        "PK": f"PATIENT#{patient_id}",
        "SK": f"DAY#{now:%Y-%m-%d}#{now:%H:%M:%S.%f}#{activity_id}",
        "activity_id": activity_id,
        "activity_type": activity_type,
        "data": data,
        "date": now.strftime("%Y-%m-%d"),
        "timestamp": stamp,
    }

    # Uses the normal AWS credential chain
    # (environment, shared profile, or IAM role).
    profile = os.getenv("AERION_AWS_PROFILE") or os.getenv("AWS_PROFILE")

    session = (
        boto3.Session(profile_name=profile, region_name=AWS_REGION)
        if profile
        else boto3.Session(region_name=AWS_REGION)
    )

    dynamodb = session.resource("dynamodb")
    table = dynamodb.Table(TABLE_NAME)

    table.put_item(
        Item=item,
        ConditionExpression="attribute_not_exists(PK) AND attribute_not_exists(SK)",
    )

    return item