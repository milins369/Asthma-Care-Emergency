import boto3
import os

from datetime import datetime, timezone
from decimal import Decimal


dynamodb = boto3.resource("dynamodb")

TABLE_NAME = os.getenv(
    "TABLE_NAME",
    "Aerion_Wearable_Alerts"
)

table = dynamodb.Table(TABLE_NAME)


# Convert Python floats into DynamoDB-compatible Decimal values

def convert_floats_to_decimal(data):

    if isinstance(data, float):
        return Decimal(str(data))

    if isinstance(data, dict):
        return {
            key: convert_floats_to_decimal(value)
            for key, value in data.items()
        }

    if isinstance(data, list):
        return [
            convert_floats_to_decimal(item)
            for item in data
        ]

    return data


def lambda_handler(event, context):

    detail = event.get("detail", {})

    patient_id = detail.get("patient_id")

    event_timestamp = detail.get(
        "event_timestamp"
    )

    event_id = detail.get("event_id")

    if not patient_id or not event_timestamp or not event_id:

        raise ValueError("Missing required event fields")

    # Validate patient ID

    if (
        not isinstance(patient_id, str)
        or len(patient_id) != 6
        or not patient_id.isdigit()
    ):

        raise ValueError("Invalid patient ID")

    # Create unique sort key

    sort_key = f"{event_timestamp}#{event_id}"

    record = {

        "patient_id": patient_id,

        "event_timestamp": sort_key,

        "event_id": event_id,

        "event_type": detail.get("event_type"),

        "parameter": detail.get("parameter"),

        "measured_value": detail.get("measured_value"),

        "threshold": detail.get("threshold"),

        "severity": detail.get("severity"),

        "device": detail.get("device"),

        "device_model": detail.get("device_model"),

        "status": "RECORDED",

        "stored_at": datetime.now(
            timezone.utc
        ).isoformat()

    }

    # Convert floats before writing to DynamoDB

    record = convert_floats_to_decimal(record)

    table.put_item(

        Item=record,

        ConditionExpression="attribute_not_exists(event_id)"

    )

    return {

        "statusCode": 200,

        "message": "Wearable abnormality stored",

        "patient_id": patient_id,

        "event_id": event_id

    }
