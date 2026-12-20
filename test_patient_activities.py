import boto3
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo
from boto3.dynamodb.conditions import Key

dynamodb = boto3.resource(
    "dynamodb",
    region_name="ap-southeast-2"
)

table = dynamodb.Table("AerionPatientActivities")


def record_activity(patient_id, activity_type, data):

    now = datetime.now(ZoneInfo("Asia/Kolkata"))
    activity_id = str(uuid.uuid4())

    item = {
        "PK": f"PATIENT#{patient_id}",
        "SK": f"DAY#{now.strftime('%Y-%m-%d')}#"
              f"{now.strftime('%H:%M:%S.%f')}#{activity_id}",

        "activity_id": activity_id,
        "activity_type": activity_type,
        "timestamp": now.isoformat(),
        "date": now.strftime("%Y-%m-%d"),
        "data": data
    }

    table.put_item(Item=item)

    print(f"SUCCESS: {activity_type} recorded for {patient_id}")


def get_activities(patient_id):

    today = datetime.now(
        ZoneInfo("Asia/Kolkata")
    ).strftime("%Y-%m-%d")

    response = table.query(
        KeyConditionExpression=
            Key("PK").eq(f"PATIENT#{patient_id}") &
            Key("SK").begins_with(f"DAY#{today}#")
    )

    return response["Items"]


# TEST PATIENT 1
record_activity(
    "123456",
    "CHATBOT",
    {
        "question": "What is asthma?",
        "status": "COMPLETED"
    }
)

record_activity(
    "123456",
    "VOICE",
    {
        "transcription": "I am experiencing breathing difficulty."
    }
)

# TEST PATIENT 2
record_activity(
    "456789",
    "CHATBOT",
    {
        "question": "How do inhalers work?",
        "status": "COMPLETED"
    }
)


# RETRIEVE PATIENT 1
print("\nPATIENT 123456 ACTIVITIES:")

for activity in get_activities("123456"):
    print(activity["activity_type"], activity["data"])


# RETRIEVE PATIENT 2
print("\nPATIENT 456789 ACTIVITIES:")

for activity in get_activities("456789"):
    print(activity["activity_type"], activity["data"])