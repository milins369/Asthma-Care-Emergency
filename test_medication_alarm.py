"""Automated verification suite for aerion_quick_api.py and medication_scheduler.py."""

from __future__ import annotations

import io
import json
import os
import unittest
import urllib.error
from datetime import datetime, timedelta
from typing import Any
from unittest.mock import patch
from zoneinfo import ZoneInfo

from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

import aerion_quick_api as api_mod
import medication_scheduler as sched_mod


VALID_TOKEN = "ExponentPushToken[AerionTestDeviceToken12345]"


class FakeSchedulerClient:
    """In-memory EventBridge Scheduler stub supporting failure & rollback tests."""

    def __init__(self) -> None:
        self.schedules: dict[str, dict[str, Any]] = {}
        self.create_calls: list[dict[str, Any]] = []
        self.delete_calls: list[tuple[str, str]] = []
        self.fail_on_create_index: int | None = None
        self.fail_delete_names: set[str] = set()
        self.fail_delete_with_error: dict[str, Exception] = {}

    def create_schedule(self, **kwargs: Any) -> dict[str, Any]:
        self.create_calls.append(kwargs)
        if (
            self.fail_on_create_index is not None
            and len(self.create_calls) == self.fail_on_create_index
        ):
            raise RuntimeError("Simulated EventBridge CreateSchedule failure")
        name = kwargs["Name"]
        self.schedules[name] = kwargs
        return {"ScheduleArn": f"arn:aws:scheduler:ap-southeast-2:123456789012:schedule/{kwargs['GroupName']}/{name}"}

    def delete_schedule(self, Name: str, GroupName: str) -> dict[str, Any]:
        self.delete_calls.append((Name, GroupName))
        if Name in self.fail_delete_with_error:
            raise self.fail_delete_with_error[Name]
        if Name in self.fail_delete_names:
            raise RuntimeError(f"Simulated DeleteSchedule failure for {Name}")
        if Name not in self.schedules:
            raise ClientError(
                {"Error": {"Code": "ResourceNotFoundException", "Message": "Not found"}},
                "DeleteSchedule",
            )
        del self.schedules[Name]
        return {}


class FakeHTTPResponse:
    """Context-managed fake urllib HTTP response."""

    def __init__(self, status: int, body: dict[str, Any] | str) -> None:
        self.status = status
        self._raw = (json.dumps(body) if isinstance(body, dict) else body).encode("utf-8")

    def getcode(self) -> int:
        return self.status

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> FakeHTTPResponse:
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> bool:
        return False


class CustomAltProvider(sched_mod.PushNotificationProvider):
    """Alternative push provider verifying Requirement 7.9 provider-swapping."""

    name = "Custom Alternative Provider"

    def __init__(self) -> None:
        self.sent: list[sched_mod.PushMessage] = []

    def validate_config(self) -> None:
        return None

    def send(self, message: sched_mod.PushMessage) -> dict[str, Any]:
        self.sent.append(message)
        return {"custom_id": f"msg-{len(self.sent)}"}


class TestMedicationAPI(unittest.TestCase):
    """Verify HTTP endpoints, validations, EventBridge payloads, and rollback."""

    def setUp(self) -> None:
        self.fake_scheduler = FakeSchedulerClient()
        api_mod.configure_scheduler_client(self.fake_scheduler)
        self.env_patch = patch.dict(
            os.environ,
            {
                "AWS_REGION": "ap-southeast-2",
                "SCHEDULE_GROUP": "aerion-test-group",
                "REMINDER_LAMBDA_ARN": "arn:aws:lambda:ap-southeast-2:123456789012:function:aerion-dispatcher",
                "SCHEDULER_ROLE_ARN": "arn:aws:iam::123456789012:role/aerion-scheduler-role",
            },
            clear=False,
        )
        self.env_patch.start()
        self.client = TestClient(api_mod.app)

    def tearDown(self) -> None:
        self.env_patch.stop()
        api_mod.configure_scheduler_client(None)

    def _future_date_str(self, days: int = 5, tz_name: str = "Asia/Kolkata") -> str:
        return (datetime.now(ZoneInfo(tz_name)).date() + timedelta(days=days)).isoformat()

    def test_health_succeeds_without_aws_config(self) -> None:
        with patch.dict(
            os.environ,
            {"REMINDER_LAMBDA_ARN": "", "SCHEDULER_ROLE_ARN": ""},
            clear=False,
        ):
            resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "ok")
        self.assertIn("Aerion", body["service"])
        self.assertNotIn("firebase", json.dumps(body).lower())
        self.assertNotIn("fcm", json.dumps(body).lower())

    def test_missing_and_placeholder_aws_config_returns_500_naming_vars(self) -> None:
        with patch.dict(
            os.environ,
            {
                "REMINDER_LAMBDA_ARN": "PASTE_YOUR_REMINDER_LAMBDA_ARN",
                "SCHEDULER_ROLE_ARN": "   ",
            },
            clear=False,
        ):
            resp = self.client.post(
                "/test-alarm",
                json={
                    "medication_name": "Salbutamol",
                    "dosage": "2 puffs",
                    "timezone": "Asia/Kolkata",
                    "device_token": VALID_TOKEN,
                },
            )
        self.assertEqual(resp.status_code, 500)
        detail = resp.json()["detail"]
        self.assertIn("REMINDER_LAMBDA_ARN", detail)
        self.assertIn("SCHEDULER_ROLE_ARN", detail)
        self.assertEqual(len(self.fake_scheduler.create_calls), 0)

        # Also enforced on DELETE /schedules (Req 8.5)
        with patch.dict(os.environ, {"SCHEDULER_ROLE_ARN": ""}, clear=False):
            del_resp = self.client.request(
                "DELETE",
                "/schedules",
                json=["aerion-dose-abc-1"],
            )
        self.assertEqual(del_resp.status_code, 500)
        self.assertIn("SCHEDULER_ROLE_ARN", del_resp.json()["detail"])
        self.assertNotIn("REMINDER_LAMBDA_ARN", del_resp.json()["detail"])

    def test_register_medication_creates_sorted_daily_crons_and_expiry_alarm(self) -> None:
        expiry_str = self._future_date_str(days=10)
        resp = self.client.post(
            "/reminders",
            json={
                "medication_name": "  Budesonide Inhaler  ",
                "dosage": "200 mcg",
                "timezone": "Asia/Kolkata",
                "device_token": f"  {VALID_TOKEN}  ",
                "intake_times": ["21:15", "07:30", "13:05"],
                "expiry_date": expiry_str,
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        self.assertTrue(data["created"])
        self.assertEqual(data["daily_dose_alarms"], 3)
        self.assertEqual(len(data["schedule_names"]), 4)
        self.assertTrue(data["expiry_alarm"].startswith(expiry_str))
        # Verify timezone-aware ISO timestamp
        parsed_expiry = datetime.fromisoformat(data["expiry_alarm"])
        self.assertIsNotNone(parsed_expiry.tzinfo)

        # Verify ascending order of created daily schedules
        calls = self.fake_scheduler.create_calls
        self.assertEqual(len(calls), 4)
        self.assertEqual(calls[0]["ScheduleExpression"], "cron(30 7 * * ? *)")
        self.assertEqual(calls[1]["ScheduleExpression"], "cron(5 13 * * ? *)")
        self.assertEqual(calls[2]["ScheduleExpression"], "cron(15 21 * * ? *)")
        self.assertTrue(calls[3]["ScheduleExpression"].startswith(f"at({expiry_str}T09:00:00)"))
        self.assertEqual(calls[3]["ActionAfterCompletion"], "DELETE")

        # Verify EndDate is 23:59:59 on expiry_date in Asia/Kolkata converted to UTC
        expected_end_utc = datetime.fromisoformat(f"{expiry_str}T23:59:59+05:30").astimezone(
            ZoneInfo("UTC")
        )
        self.assertEqual(calls[0]["EndDate"], expected_end_utc)
        self.assertEqual(calls[0]["FlexibleTimeWindow"], {"Mode": "OFF"})

        payload0 = json.loads(calls[0]["Target"]["Input"])
        self.assertEqual(payload0["notification_type"], "medication")
        self.assertEqual(payload0["medication_name"], "Budesonide Inhaler")
        self.assertEqual(payload0["scheduled_time"], "07:30")
        self.assertEqual(payload0["device_token"], VALID_TOKEN)

    def test_expiry_today_after_9am_schedules_two_minutes_ahead(self) -> None:
        tz = ZoneInfo("Asia/Kolkata")
        fake_now = datetime(2026, 12, 18, 10, 30, 0, tzinfo=tz)

        class FrozenDateTime(datetime):
            @classmethod
            def now(cls, tz: Any = None) -> datetime:
                return fake_now if tz is None else fake_now.astimezone(tz)

        with patch.object(api_mod, "datetime", FrozenDateTime):
            resp = self.client.post(
                "/reminders",
                json={
                    "medication_name": "Montelukast",
                    "dosage": "10 mg",
                    "timezone": "Asia/Kolkata",
                    "device_token": VALID_TOKEN,
                    "intake_times": ["22:00"],
                    "expiry_date": "2026-12-18",
                },
            )
        self.assertEqual(resp.status_code, 200, resp.text)
        data = resp.json()
        self.assertEqual(data["expiry_alarm"], "2026-12-18T10:32:00+05:30")
        expiry_call = self.fake_scheduler.create_calls[1]
        self.assertEqual(expiry_call["ScheduleExpression"], "at(2026-12-18T10:32:00)")

    def test_validation_errors_return_http_400_with_zero_schedules_created(self) -> None:
        future = self._future_date_str(days=3)
        past = self._future_date_str(days=-1)

        invalid_payloads = [
            # Whitespace-only medication_name
            {
                "medication_name": "   ",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["08:00"],
                "expiry_date": future,
            },
            # Oversized dosage (> 100 chars)
            {
                "medication_name": "Albuterol",
                "dosage": "d" * 101,
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["08:00"],
                "expiry_date": future,
            },
            # Unpadded HH:MM
            {
                "medication_name": "Albuterol",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["8:00"],
                "expiry_date": future,
            },
            # Duplicate intake times
            {
                "medication_name": "Albuterol",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["08:00", "08:00"],
                "expiry_date": future,
            },
            # Too many intake times (> 12)
            {
                "medication_name": "Albuterol",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": [f"{h:02d}:00" for h in range(13)],
                "expiry_date": future,
            },
            # Unknown timezone
            {
                "medication_name": "Albuterol",
                "dosage": "2 puffs",
                "timezone": "Invalid/Zone",
                "device_token": VALID_TOKEN,
                "intake_times": ["08:00"],
                "expiry_date": future,
            },
            # Short device_token after stripping
            {
                "medication_name": "Albuterol",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": "   too-short   ",
                "intake_times": ["08:00"],
                "expiry_date": future,
            },
            # Past expiry_date
            {
                "medication_name": "Albuterol",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["08:00"],
                "expiry_date": past,
            },
        ]

        for payload in invalid_payloads:
            resp = self.client.post("/reminders", json=payload)
            self.assertEqual(resp.status_code, 400, f"Payload should 400: {payload} -> {resp.text}")
            self.assertTrue(isinstance(resp.json().get("detail"), str) and len(resp.json()["detail"]) > 0)

        self.assertEqual(len(self.fake_scheduler.create_calls), 0)
        self.assertEqual(len(self.fake_scheduler.delete_calls), 0)

    def test_test_alarm_endpoint_creates_two_minute_one_time_schedule(self) -> None:
        resp = self.client.post(
            "/test-alarm",
            json={
                "medication_name": "Rescue Inhaler",
                "dosage": "2 puffs",
                "timezone": "UTC",
                "device_token": VALID_TOKEN,
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        body = resp.json()
        self.assertTrue(body["created"])
        self.assertTrue(body["schedule_name"].startswith("aerion-test-"))
        self.assertEqual(len(self.fake_scheduler.create_calls), 1)
        call = self.fake_scheduler.create_calls[0]
        self.assertEqual(call["FlexibleTimeWindow"], {"Mode": "OFF"})
        self.assertEqual(call["ActionAfterCompletion"], "DELETE")

    def test_partial_failure_rollback_attempts_all_deletes_and_reports_counts(self) -> None:
        # 3 intake times + 1 expiry = 4 schedules; fail on 4th (expiry) creation
        self.fake_scheduler.fail_on_create_index = 4
        future = self._future_date_str(days=7)

        # Even if deleting the 1st created schedule fails, rollback MUST continue for 2nd and 3rd!
        def fail_first_delete(name: str, GroupName: str) -> dict[str, Any]:
            raise RuntimeError("Transient delete failure")

        # Pre-seed failure on the first generated name via fail_delete_with_error hook after creation:
        original_create = self.fake_scheduler.create_schedule

        def create_and_arm_delete_failure(**kwargs: Any) -> dict[str, Any]:
            res = original_create(**kwargs)
            if len(self.fake_scheduler.create_calls) == 1:
                self.fake_scheduler.fail_delete_names.add(kwargs["Name"])
            return res

        self.fake_scheduler.create_schedule = create_and_arm_delete_failure  # type: ignore[method-assign]

        resp = self.client.post(
            "/reminders",
            json={
                "medication_name": "Formoterol",
                "dosage": "12 mcg",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["07:00", "13:00", "19:00"],
                "expiry_date": future,
            },
        )
        self.assertEqual(resp.status_code, 502)
        detail = resp.json()["detail"]
        self.assertIn("Simulated EventBridge CreateSchedule failure", detail)
        self.assertIn("2 deleted", detail)
        self.assertIn("1 deletion(s) failed", detail)
        # Exactly 1 delete attempt per created schedule (3 created -> 3 delete attempts)
        self.assertEqual(len(self.fake_scheduler.delete_calls), 3)

    def test_cancel_schedules_deduplicates_reports_not_found_and_rejects_blank(self) -> None:
        future = self._future_date_str(days=4)
        reg = self.client.post(
            "/reminders",
            json={
                "medication_name": "Symbicort",
                "dosage": "1 puff",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
                "intake_times": ["09:00"],
                "expiry_date": future,
            },
        ).json()
        sched_a, sched_b = reg["schedule_names"]

        # Reject empty list
        empty_resp = self.client.request("DELETE", "/schedules", json=[])
        self.assertEqual(empty_resp.status_code, 400)

        # Reject blank element without deleting anything
        blank_resp = self.client.request("DELETE", "/schedules", json=[sched_a, "   "])
        self.assertEqual(blank_resp.status_code, 400)
        self.assertIn(sched_a, self.fake_scheduler.schedules)

        # Deduplicate repeated names and report missing ones
        del_resp = self.client.request(
            "DELETE",
            "/schedules",
            json={"schedule_names": [sched_a, sched_a, "missing-1", "missing-1", sched_b]},
        )
        self.assertEqual(del_resp.status_code, 200, del_resp.text)
        body = del_resp.json()
        self.assertEqual(body["deleted"], [sched_a, sched_b])
        self.assertEqual(body["not_found"], ["missing-1"])
        self.assertEqual(len(self.fake_scheduler.schedules), 0)

    def test_test_alarm_validation_400_and_eventbridge_failure_502(self) -> None:
        bad_resp = self.client.post(
            "/test-alarm",
            json={
                "medication_name": "",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
            },
        )
        self.assertEqual(bad_resp.status_code, 400)
        self.assertIn("medication_name", bad_resp.json()["detail"])

        self.fake_scheduler.fail_on_create_index = 1
        fail_resp = self.client.post(
            "/test-alarm",
            json={
                "medication_name": "Rescue Inhaler",
                "dosage": "2 puffs",
                "timezone": "Asia/Kolkata",
                "device_token": VALID_TOKEN,
            },
        )
        self.assertEqual(fail_resp.status_code, 502)
        self.assertIn("EventBridge schedule creation failed", fail_resp.json()["detail"])

    def test_cancel_schedules_502_keeps_prior_deletions_intact(self) -> None:
        self.fake_scheduler.create_schedule(
            Name="sched-1",
            GroupName="aerion-test-group",
            ScheduleExpression="at(2027-01-01T09:00:00)",
            Target={"Arn": "a", "RoleArn": "r", "Input": "{}"},
        )
        self.fake_scheduler.create_schedule(
            Name="sched-2",
            GroupName="aerion-test-group",
            ScheduleExpression="at(2027-01-01T09:00:00)",
            Target={"Arn": "a", "RoleArn": "r", "Input": "{}"},
        )
        self.fake_scheduler.fail_delete_names.add("sched-2")

        resp = self.client.request("DELETE", "/schedules", json=["sched-1", "sched-2"])
        self.assertEqual(resp.status_code, 502)
        self.assertNotIn("sched-1", self.fake_scheduler.schedules)
        self.assertIn("sched-2", self.fake_scheduler.schedules)


class TestNotificationDispatcher(unittest.TestCase):
    """Verify Firebase-free push notification abstraction and Lambda handler."""

    def test_missing_or_blank_device_token_fails_before_reading_provider_config(self) -> None:
        with patch.dict(os.environ, {"PUSH_PROVIDER": "invalid-provider"}, clear=False):
            for bad_event in [
                {"notification_type": "medication"},
                {"notification_type": "medication", "device_token": ""},
                {"notification_type": "medication", "device_token": "   "},
            ]:
                with self.assertRaises(ValueError) as ctx:
                    sched_mod.lambda_handler(bad_event, None)
                self.assertIn("device_token", str(ctx.exception))

    def test_unsupported_notification_type_names_rejected_value(self) -> None:
        with self.assertRaises(ValueError) as ctx:
            sched_mod.dispatch_notification(
                {"device_token": VALID_TOKEN, "notification_type": "refill-alert"},
                provider=sched_mod.DryRunPushProvider(),
            )
        self.assertIn("refill-alert", str(ctx.exception))

    def test_expo_provider_delivers_all_three_types_including_test_details(self) -> None:
        captured: list[dict[str, Any]] = []

        def fake_urlopen(req: Any, timeout: int = 15) -> FakeHTTPResponse:
            self.assertEqual(timeout, 15)
            captured.append(json.loads(req.data.decode("utf-8")))
            return FakeHTTPResponse(200, {"data": {"status": "ok", "id": "expo-ticket-1"}})

        with patch.dict(os.environ, {"PUSH_PROVIDER": "expo"}, clear=False):
            with patch("urllib.request.urlopen", side_effect=fake_urlopen):
                r1 = sched_mod.lambda_handler(
                    {
                        "notification_type": "medication",
                        "medication_id": "med-1",
                        "medication_name": "Albuterol",
                        "dosage": "2 puffs",
                        "scheduled_time": "08:00",
                        "device_token": VALID_TOKEN,
                    }
                )
                r2 = sched_mod.lambda_handler(
                    {
                        "notification_type": "expiry",
                        "medication_id": "med-1",
                        "medication_name": "Albuterol",
                        "dosage": "2 puffs",
                        "device_token": VALID_TOKEN,
                    }
                )
                r3 = sched_mod.lambda_handler(
                    {
                        "notification_type": "test",
                        "medication_id": "test-1",
                        "medication_name": "Albuterol",
                        "dosage": "2 puffs",
                        "device_token": VALID_TOKEN,
                    }
                )

        self.assertEqual(r1["provider"], "Expo Push Service")
        self.assertTrue(r1["success"] and r2["success"] and r3["success"])
        self.assertEqual(len(captured), 3)
        self.assertIn("Albuterol", captured[0]["body"])
        self.assertIn("08:00", captured[0]["body"])
        self.assertIn("expires today", captured[1]["body"].lower())
        self.assertIn("test", captured[2]["title"].lower())
        self.assertIn("Albuterol", captured[2]["body"])
        self.assertIn("2 puffs", captured[2]["body"])
        self.assertEqual(captured[2]["priority"], "high")

    def test_http_error_and_timeout_raise_descriptive_errors(self) -> None:
        http_err = urllib.error.HTTPError(
            url="https://example.com/push",
            code=503,
            msg="Service Unavailable",
            hdrs=None,  # type: ignore[arg-type]
            fp=io.BytesIO(b'{"error":"gateway down"}'),
        )
        with patch.dict(
            os.environ,
            {"PUSH_PROVIDER": "webhook", "PUSH_WEBHOOK_URL": "https://example.com/push"},
            clear=False,
        ):
            with patch("urllib.request.urlopen", side_effect=http_err):
                with self.assertRaises(RuntimeError) as ctx:
                    sched_mod.lambda_handler(
                        {"notification_type": "test", "device_token": VALID_TOKEN}
                    )
            self.assertIn("503", str(ctx.exception))
            self.assertIn("gateway down", str(ctx.exception))

            with patch("urllib.request.urlopen", side_effect=TimeoutError("timed out")):
                with self.assertRaises(RuntimeError) as ctx2:
                    sched_mod.lambda_handler(
                        {"notification_type": "test", "device_token": VALID_TOKEN}
                    )
            self.assertIn("15s", str(ctx2.exception))

    def test_missing_webhook_config_raises_before_http_call(self) -> None:
        with patch.dict(
            os.environ,
            {"PUSH_PROVIDER": "webhook", "PUSH_WEBHOOK_URL": ""},
            clear=False,
        ):
            with patch("urllib.request.urlopen") as mock_open:
                with self.assertRaises(RuntimeError) as ctx:
                    sched_mod.lambda_handler(
                        {"notification_type": "medication", "device_token": VALID_TOKEN}
                    )
                self.assertIn("PUSH_WEBHOOK_URL", str(ctx.exception))
                mock_open.assert_not_called()

    def test_swapping_custom_provider_delivers_all_types(self) -> None:
        alt = CustomAltProvider()
        for ntype in ("medication", "expiry", "test"):
            res = sched_mod.dispatch_notification(
                {
                    "notification_type": ntype,
                    "medication_id": "med-99",
                    "medication_name": "Fluticasone",
                    "dosage": "100 mcg",
                    "device_token": VALID_TOKEN,
                },
                provider=alt,
            )
            self.assertTrue(res["success"])
            self.assertEqual(res["provider"], "Custom Alternative Provider")
            self.assertEqual(res["notification_type"], ntype)
        self.assertEqual(len(alt.sent), 3)

    def test_expo_ticket_error_raises_runtime_error(self) -> None:
        def fake_urlopen(req: Any, timeout: int = 15) -> FakeHTTPResponse:
            return FakeHTTPResponse(
                200,
                {
                    "data": {
                        "status": "error",
                        "message": "Device not registered",
                        "details": {"error": "DeviceNotRegistered"},
                    }
                },
            )

        with patch.dict(os.environ, {"PUSH_PROVIDER": "expo"}, clear=False):
            with patch("urllib.request.urlopen", side_effect=fake_urlopen):
                with self.assertRaises(RuntimeError) as ctx:
                    sched_mod.lambda_handler(
                        {"notification_type": "medication", "device_token": VALID_TOKEN}
                    )
        self.assertIn("Device not registered", str(ctx.exception))

    def test_sns_provider_config_and_delivery_paths(self) -> None:
        class FakeSNS:
            def __init__(self) -> None:
                self.endpoints: list[tuple[str, str]] = []
                self.published: list[dict[str, Any]] = []

            def create_platform_endpoint(
                self, PlatformApplicationArn: str, Token: str
            ) -> dict[str, str]:
                self.endpoints.append((PlatformApplicationArn, Token))
                return {"EndpointArn": "arn:aws:sns:ap-southeast-2:123:endpoint/APNS/app/ep1"}

            def publish(self, **kwargs: Any) -> dict[str, str]:
                self.published.append(kwargs)
                return {"MessageId": "sns-msg-123"}

        # Missing SNS config raises before sending when token is not an SNS ARN
        with patch.dict(
            os.environ,
            {"SNS_PLATFORM_APPLICATION_ARN": "", "SNS_TOPIC_ARN": ""},
            clear=False,
        ):
            provider = sched_mod.SnsPushProvider(sns_client=FakeSNS())
            with self.assertRaises(RuntimeError) as ctx:
                sched_mod.dispatch_notification(
                    {"notification_type": "test", "device_token": VALID_TOKEN},
                    provider=provider,
                )
            self.assertIn("SNS_PLATFORM_APPLICATION_ARN", str(ctx.exception))

        # Direct SNS Endpoint ARN works without platform application ARN
        fake_sns = FakeSNS()
        arn_provider = sched_mod.SnsPushProvider(
            platform_application_arn="",
            topic_arn="",
            sns_client=fake_sns,
        )
        res = sched_mod.dispatch_notification(
            {
                "notification_type": "expiry",
                "medication_name": "Inhaler",
                "dosage": "2 puffs",
                "device_token": "arn:aws:sns:ap-southeast-2:123456789012:endpoint/APNS/aerion/ep99",
            },
            provider=arn_provider,
        )
        self.assertTrue(res["success"])
        self.assertEqual(res["provider"], "Amazon SNS")
        self.assertEqual(len(fake_sns.published), 1)
        self.assertEqual(
            fake_sns.published[0]["TargetArn"],
            "arn:aws:sns:ap-southeast-2:123456789012:endpoint/APNS/aerion/ep99",
        )

        # PlatformApplicationArn registers endpoint and publishes
        fake_sns2 = FakeSNS()
        app_provider = sched_mod.SnsPushProvider(
            platform_application_arn="arn:aws:sns:ap-southeast-2:123:app/APNS/aerion",
            sns_client=fake_sns2,
        )
        res2 = sched_mod.dispatch_notification(
            {"notification_type": "medication", "device_token": VALID_TOKEN},
            provider=app_provider,
        )
        self.assertTrue(res2["success"])
        self.assertEqual(len(fake_sns2.endpoints), 1)
        self.assertEqual(len(fake_sns2.published), 1)

    def test_zero_firebase_or_database_references_in_core_files(self) -> None:
        forbidden = ("firebase", "firestore", "fcm", "sqlite", "dynamodb", "sqlalchemy", "psycopg", "pymongo")
        for filename in ("aerion_quick_api.py", "medication_scheduler.py"):
            with open(filename, "r", encoding="utf-8") as fh:
                content = fh.read().lower()
            for term in forbidden:
                self.assertNotIn(
                    term,
                    content,
                    f"Forbidden term '{term}' found in {filename}",
                )


if __name__ == "__main__":
    unittest.main()
