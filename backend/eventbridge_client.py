import boto3
import json
import os

from datetime import datetime, timezone
from uuid import uuid4


AWS_REGION = os.getenv(
    "AWS_REGION",
    "ap-southeast-2"
)

EVENT_BUS = os.getenv(
    "EVENT_BUS",
    "Aerion-Wearable-Bus"
)


eventbridge = boto3.client(
    "events",
    region_name=AWS_REGION
)


def publish_alert(patient_id, reading, alert):

    timestamp = datetime.now(
        timezone.utc
    ).isoformat()

    event_id = str(uuid4())

    event_data = {

        "event_id": event_id,

        "patient_id": patient_id,

        "event_timestamp": timestamp,

        "event_type": alert["event_type"],

        "parameter": alert["parameter"],

        "measured_value": alert["measured_value"],

        "threshold": alert["threshold"],

        "severity": alert["severity"],

        "device": reading.device,

        "device_model": reading.device_model

    }

    response = eventbridge.put_events(

        Entries=[

            {

                "Source": "aerion.wearable",

                "DetailType": "WearableAbnormality",

                "Detail": json.dumps(event_data),

                "EventBusName": EVENT_BUS

            }

        ]

    )

    if response.get("FailedEntryCount", 0) > 0:

        raise RuntimeError(
            f"EventBridge publishing failed: {response}"
        )

    return event_data