import os

from fastapi import FastAPI, HTTPException, Header

from models import WearableReading

from threshold_engine import evaluate_reading

from eventbridge_client import publish_alert


app = FastAPI(

    title="Aerion Wearable Monitoring API",

    version="1.0.0"

)


API_SECRET = os.getenv("AERION_API_SECRET")


def authenticate(token):

    if not API_SECRET or token != API_SECRET:

        raise HTTPException(
            status_code=401,
            detail="Unauthorized"
        )


@app.get("/health")
def health():

    return {

        "status": "running",

        "service": "Aerion Wearable Monitoring"

    }


@app.post("/wearable/readings")
def receive_reading(

    reading: WearableReading,

    authorization: str = Header(None)

):

    authenticate(authorization)

    # Evaluate incoming readings

    alerts = evaluate_reading(reading)

    published_events = []

    # Publish abnormality events

    for alert in alerts:

        event = publish_alert(

            patient_id=reading.patient_id,

            reading=reading,

            alert=alert

        )

        published_events.append(event)

    return {

        "success": True,

        "patient_id": reading.patient_id,

        "device": reading.device,

        "alerts_detected": len(alerts),

        "events_published": len(published_events),

        "events": published_events

    }