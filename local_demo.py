"""End-to-end local simulator & live demo for Aerion Medication Alarm Scheduler.

Demonstrates the complete backend workflow without AWS credentials or databases:
  React Native HTTP Request -> aerion_quick_api.py -> Simulated EventBridge
  -> medication_scheduler.lambda_handler -> Push Notification Delivery

Usage:
  python local_demo.py          # Runs full automated end-to-end demo scenario
  python local_demo.py --serve  # Runs local FastAPI server + simulator routes on :8000
"""

from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import uvicorn
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

import aerion_quick_api as api_mod
import medication_scheduler as sched_mod


class LocalEventBridgeSimulator:
    """In-memory EventBridge Scheduler simulator capable of firing Lambda payloads."""

    def __init__(self) -> None:
        self.schedules: dict[str, dict[str, Any]] = {}
        self.fail_on_create_call: int | None = None
        self.create_call_count = 0

    def create_schedule(self, **kwargs: Any) -> dict[str, Any]:
        self.create_call_count += 1
        if (
            self.fail_on_create_call is not None
            and self.create_call_count == self.fail_on_create_call
        ):
            raise RuntimeError("Simulated EventBridge throttling error")
        name = kwargs["Name"]
        self.schedules[name] = kwargs
        return {
            "ScheduleArn": (
                f"arn:aws:scheduler:ap-southeast-2:000000000000:"
                f"schedule/{kwargs['GroupName']}/{name}"
            )
        }

    def delete_schedule(self, Name: str, GroupName: str) -> dict[str, Any]:
        if Name not in self.schedules:
            raise ClientError(
                {"Error": {"Code": "ResourceNotFoundException", "Message": "Not found"}},
                "DeleteSchedule",
            )
        del self.schedules[Name]
        return {}

    def fire_schedule(self, name: str) -> dict[str, Any]:
        """Invoke medication_scheduler.lambda_handler as EventBridge would when due."""
        schedule = self.schedules[name]
        event_payload = json.loads(schedule["Target"]["Input"])
        result = sched_mod.lambda_handler(event_payload, None)
        if schedule.get("ActionAfterCompletion") == "DELETE":
            del self.schedules[name]
        return result


def _configure_demo_env() -> None:
    os.environ.setdefault("AWS_REGION", "ap-southeast-2")
    os.environ.setdefault("SCHEDULE_GROUP", "aerion-medication-reminders")
    os.environ["REMINDER_LAMBDA_ARN"] = (
        "arn:aws:lambda:ap-southeast-2:123456789012:function:aerion-medication-dispatcher"
    )
    os.environ["SCHEDULER_ROLE_ARN"] = (
        "arn:aws:iam::123456789012:role/aerion-eventbridge-scheduler-role"
    )
    os.environ["PUSH_PROVIDER"] = "dry_run"


def run_demo() -> None:
    """Execute a complete end-to-end demo and print live progress."""
    _configure_demo_env()
    simulator = LocalEventBridgeSimulator()
    api_mod.configure_scheduler_client(simulator)
    client = TestClient(api_mod.app)

    print("=== 1. Health Check (no AWS creds needed) ===")
    saved_lambda = os.environ.pop("REMINDER_LAMBDA_ARN")
    health_resp = client.get("/health")
    print("GET /health ->", health_resp.status_code, health_resp.json())
    os.environ["REMINDER_LAMBDA_ARN"] = saved_lambda

    print("\n=== 2. Input Validation Guardrails (HTTP 400) ===")
    bad_resp = client.post(
        "/reminders",
        json={
            "medication_name": "Salbutamol Inhaler",
            "dosage": "2 puffs",
            "timezone": "Asia/Kolkata",
            "device_token": "ExponentPushToken[DemoDeviceToken1234567]",
            "intake_times": ["9:00"],  # unpadded invalid time
            "expiry_date": "2027-01-15",
        },
    )
    print("Bad intake_time ->", bad_resp.status_code, bad_resp.json())

    print("\n=== 3. Test Alarm -> EventBridge -> Lambda Push ===")
    test_resp = client.post(
        "/test-alarm",
        json={
            "medication_name": "Salbutamol Rescue Inhaler",
            "dosage": "2 puffs",
            "timezone": "Asia/Kolkata",
            "device_token": "ExponentPushToken[DemoDeviceToken1234567]",
        },
    )
    test_data = test_resp.json()
    print("POST /test-alarm ->", test_resp.status_code, test_data)
    dispatched_test = simulator.fire_schedule(test_data["schedule_name"])
    print("Triggered Test Push ->", json.dumps(dispatched_test, indent=2))

    print("\n=== 4. Register Daily Inhaler + Expiry Alarm ===")
    expiry = (datetime.now(ZoneInfo("Asia/Kolkata")).date() + timedelta(days=30)).isoformat()
    reg_resp = client.post(
        "/reminders",
        json={
            "medication_name": "Budesonide Inhaler",
            "dosage": "200 mcg (1 puff)",
            "timezone": "Asia/Kolkata",
            "device_token": "ExponentPushToken[DemoDeviceToken1234567]",
            "intake_times": ["21:00", "08:00", "14:00"],
            "expiry_date": expiry,
        },
    )
    reg_data = reg_resp.json()
    print("POST /reminders ->", reg_resp.status_code, json.dumps(reg_data, indent=2))

    dose_schedule = reg_data["schedule_names"][0]
    expiry_schedule = reg_data["schedule_names"][-1]
    print("\nFiring first daily cron alarm:", dose_schedule)
    print("->", json.dumps(simulator.fire_schedule(dose_schedule), indent=2))
    print("\nFiring expiry alarm:", expiry_schedule)
    print("->", json.dumps(simulator.fire_schedule(expiry_schedule), indent=2))

    print("\n=== 5. Partial Failure Rollback Check (HTTP 502) ===")
    simulator.create_call_count = 0
    simulator.fail_on_create_call = 3
    fail_resp = client.post(
        "/reminders",
        json={
            "medication_name": "Montelukast",
            "dosage": "10 mg",
            "timezone": "Asia/Kolkata",
            "device_token": "ExponentPushToken[DemoDeviceToken1234567]",
            "intake_times": ["07:00", "19:00"],
            "expiry_date": expiry,
        },
    )
    print("Simulated mid-registration failure ->", fail_resp.status_code, fail_resp.json())
    simulator.fail_on_create_call = None

    print("\n=== 6. Cancel Remaining Schedules ===")
    cancel_resp = client.request(
        "DELETE",
        "/schedules",
        json=reg_data["schedule_names"] + ["nonexistent-schedule"],
    )
    print("DELETE /schedules ->", cancel_resp.status_code, cancel_resp.json())
    print("Remaining active schedules in simulator:", list(simulator.schedules.keys()))


def run_server() -> None:
    """Start local FastAPI server wired to the EventBridge simulator for manual/mobile testing."""
    _configure_demo_env()
    simulator = LocalEventBridgeSimulator()
    api_mod.configure_scheduler_client(simulator)

    @api_mod.app.get("/demo/schedules")
    def demo_list_schedules() -> dict[str, Any]:
        return {
            "active_schedules": [
                {
                    "name": name,
                    "expression": spec["ScheduleExpression"],
                    "timezone": spec["ScheduleExpressionTimezone"],
                    "payload": json.loads(spec["Target"]["Input"]),
                }
                for name, spec in simulator.schedules.items()
            ]
        }

    @api_mod.app.post("/demo/trigger/{schedule_name}")
    def demo_trigger(schedule_name: str) -> dict[str, Any]:
        if schedule_name not in simulator.schedules:
            return {"triggered": False, "detail": f"Schedule '{schedule_name}' not found."}
        return {"triggered": True, "dispatch_result": simulator.fire_schedule(schedule_name)}

    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    print(f"Starting local Aerion Medication Alarm Simulator at http://{host}:{port}/docs")
    uvicorn.run(api_mod.app, host=host, port=port)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Aerion Medication Alarm local simulator")
    parser.add_argument(
        "--serve",
        action="store_true",
        help="Run a local Uvicorn server with simulator inspection endpoints.",
    )
    args = parser.parse_args()
    if args.serve:
        run_server()
    else:
        run_demo()
