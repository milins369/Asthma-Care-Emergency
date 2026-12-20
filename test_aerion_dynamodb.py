from aerion_dynamodb import record_activity

result = record_activity(
    patient_id="123456",
    activity_type="VOICE",
    data={
        "session_id": "voice-test-001",
        "transcription": "I am experiencing breathing difficulty.",
        "status": "COMPLETED"
    }
)

print("DynamoDB voice write result:", result)