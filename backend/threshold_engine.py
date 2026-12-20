
import os


LOW_BPM = float(os.getenv("LOW_BPM", "55"))

HIGH_BPM = float(os.getenv("HIGH_BPM", "103"))

LOW_SPO2 = float(os.getenv("LOW_SPO2", "96"))

CRITICAL_SPO2 = float(
    os.getenv("CRITICAL_SPO2", "90")
)


def evaluate_reading(reading):

    alerts = []

    bpm = reading.bpm

    spo2 = reading.spo2

    # LOW HEART RATE

    if bpm is not None and bpm < LOW_BPM:

        alerts.append({

            "event_type": "LOW_HEART_RATE",

            "parameter": "bpm",

            "measured_value": bpm,

            "threshold": LOW_BPM,

            "severity": "WARNING"

        })

    # HIGH HEART RATE

    if bpm is not None and bpm > HIGH_BPM:

        alerts.append({

            "event_type": "HIGH_HEART_RATE",

            "parameter": "bpm",

            "measured_value": bpm,

            "threshold": HIGH_BPM,

            "severity": "WARNING"

        })

    # LOW SPO2

    if spo2 is not None and spo2 < LOW_SPO2:

        severity = (
            "CRITICAL"
            if spo2 < CRITICAL_SPO2
            else "WARNING"
        )

        alerts.append({

            "event_type": "LOW_SPO2",

            "parameter": "spo2",

            "measured_value": spo2,

            "threshold": LOW_SPO2,

            "severity": severity

        })

    return alerts