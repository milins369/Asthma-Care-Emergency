"""AWS Lambda notification dispatcher for Aerion medication alarms.

Receives scheduled alarm events from Amazon EventBridge Scheduler and delivers
mobile push notifications through a configurable, provider-agnostic push
notification abstraction (Expo Push, Amazon SNS, generic HTTPS Webhook, or
local dry-run mode). Operates without database connections.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError


DEFAULT_AWS_REGION = "ap-southeast-2"
DEFAULT_PUSH_PROVIDER = "expo"
DEFAULT_EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
DEFAULT_HTTP_TIMEOUT_SECONDS = 15

VALID_NOTIFICATION_TYPES = ("medication", "expiry", "test")


@dataclass(frozen=True)
class PushMessage:
    """Provider-agnostic push notification payload."""

    device_token: str
    notification_type: str
    title: str
    body: str
    data: dict[str, str] = field(default_factory=dict)
    priority: str = "high"
    sound: str = "default"


class PushNotificationProvider(ABC):
    """Abstract base class for pluggable push notification providers."""

    name: str = "base"

    @abstractmethod
    def validate_config(self) -> None:
        """Validate provider configuration before attempting delivery."""

    @abstractmethod
    def send(self, message: PushMessage) -> dict[str, Any]:
        """Deliver a single push notification and return provider metadata."""


def _read_clean_str(value: Any, default: str = "") -> str:
    """Return a stripped string or default when value is absent/blank."""
    if value is None:
        return default
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned if cleaned else default
    cleaned = str(value).strip()
    return cleaned if cleaned else default


def _post_json(
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str],
    provider_name: str,
    timeout: int = DEFAULT_HTTP_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """POST JSON payload using stdlib urllib with strict timeout and error detail."""
    encoded = json.dumps(payload).encode("utf-8")
    request_headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        **headers,
    }
    req = urllib.request.Request(
        url=url,
        data=encoded,
        headers=request_headers,
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status_code = getattr(resp, "status", resp.getcode())
            raw_body = resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        error_body = ""
        try:
            error_body = exc.read().decode("utf-8", errors="replace").strip()
        except Exception:
            error_body = ""
        detail = f"{provider_name} HTTP {exc.code}"
        if error_body:
            detail = f"{detail}: {error_body}"
        raise RuntimeError(detail) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise RuntimeError(
            f"{provider_name} delivery failed or timed out after {timeout}s: {exc}"
        ) from exc

    if not 200 <= status_code < 300:
        detail = f"{provider_name} HTTP {status_code}"
        if raw_body.strip():
            detail = f"{detail}: {raw_body.strip()}"
        raise RuntimeError(detail)

    if not raw_body.strip():
        return {"status_code": status_code}

    try:
        parsed = json.loads(raw_body)
        if isinstance(parsed, dict):
            return parsed
        return {"status_code": status_code, "body": parsed}
    except json.JSONDecodeError:
        return {"status_code": status_code, "body": raw_body.strip()}


def _validate_http_url(url: str, env_var_name: str) -> str:
    """Ensure a configured endpoint URL is non-empty and uses HTTP/HTTPS."""
    cleaned = url.strip()
    if not cleaned:
        raise RuntimeError(f"{env_var_name} is missing or empty.")
    if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
        raise RuntimeError(
            f"{env_var_name} is invalid: must start with http:// or https://."
        )
    return cleaned


class ExpoPushProvider(PushNotificationProvider):
    """Push provider targeting React Native via Expo Push Notification Service."""

    name = "Expo Push Service"

    def __init__(
        self,
        push_url: str | None = None,
        access_token: str | None = None,
        timeout: int = DEFAULT_HTTP_TIMEOUT_SECONDS,
    ) -> None:
        self.push_url = (
            os.getenv("EXPO_PUSH_URL", DEFAULT_EXPO_PUSH_URL)
            if push_url is None
            else push_url
        )
        self.access_token = (
            os.getenv("EXPO_ACCESS_TOKEN", "")
            if access_token is None
            else access_token
        )
        self.timeout = timeout

    def validate_config(self) -> None:
        self.push_url = _validate_http_url(self.push_url, "EXPO_PUSH_URL")

    def send(self, message: PushMessage) -> dict[str, Any]:
        self.validate_config()

        headers: dict[str, str] = {}
        token = self.access_token.strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"

        payload = {
            "to": message.device_token,
            "title": message.title,
            "body": message.body,
            "sound": message.sound,
            "priority": message.priority,
            "channelId": "medication-alarms",
            "data": message.data,
        }

        response_data = _post_json(
            url=self.push_url,
            payload=payload,
            headers=headers,
            provider_name=self.name,
            timeout=self.timeout,
        )

        ticket = response_data.get("data")
        if isinstance(ticket, list) and ticket:
            ticket = ticket[0]
        if isinstance(ticket, dict) and ticket.get("status") == "error":
            err_msg = ticket.get("message", "Expo push ticket error")
            err_details = ticket.get("details")
            raise RuntimeError(
                f"{self.name} rejected notification: {err_msg} ({err_details})"
            )

        return response_data


class WebhookPushProvider(PushNotificationProvider):
    """Push provider delivering alarm payloads to a custom HTTPS push gateway."""

    name = "Webhook Push Gateway"

    def __init__(
        self,
        webhook_url: str | None = None,
        auth_token: str | None = None,
        timeout: int = DEFAULT_HTTP_TIMEOUT_SECONDS,
    ) -> None:
        self.webhook_url = (
            os.getenv("PUSH_WEBHOOK_URL", "")
            if webhook_url is None
            else webhook_url
        )
        self.auth_token = (
            os.getenv("PUSH_WEBHOOK_AUTH_TOKEN", "")
            if auth_token is None
            else auth_token
        )
        self.timeout = timeout

    def validate_config(self) -> None:
        self.webhook_url = _validate_http_url(self.webhook_url, "PUSH_WEBHOOK_URL")

    def send(self, message: PushMessage) -> dict[str, Any]:
        self.validate_config()

        headers: dict[str, str] = {}
        token = self.auth_token.strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"

        payload = {
            "device_token": message.device_token,
            "notification_type": message.notification_type,
            "title": message.title,
            "body": message.body,
            "priority": message.priority,
            "sound": message.sound,
            "data": message.data,
        }

        return _post_json(
            url=self.webhook_url,
            payload=payload,
            headers=headers,
            provider_name=self.name,
            timeout=self.timeout,
        )


class SnsPushProvider(PushNotificationProvider):
    """Push provider using Amazon SNS mobile endpoints or SNS topics."""

    name = "Amazon SNS"

    def __init__(
        self,
        region_name: str | None = None,
        platform_application_arn: str | None = None,
        topic_arn: str | None = None,
        sns_client: Any = None,
    ) -> None:
        self.region_name = (
            os.getenv("AWS_REGION", DEFAULT_AWS_REGION).strip() or DEFAULT_AWS_REGION
            if region_name is None
            else region_name
        )
        self.platform_application_arn = (
            os.getenv("SNS_PLATFORM_APPLICATION_ARN", "")
            if platform_application_arn is None
            else platform_application_arn
        ).strip()
        self.topic_arn = (
            os.getenv("SNS_TOPIC_ARN", "")
            if topic_arn is None
            else topic_arn
        ).strip()
        self._sns_client = sns_client

    def _get_client(self) -> Any:
        if self._sns_client is None:
            self._sns_client = boto3.client("sns", region_name=self.region_name)
        return self._sns_client

    def validate_config(self) -> None:
        if not self.platform_application_arn and not self.topic_arn:
            raise RuntimeError(
                "Amazon SNS configuration is missing: set "
                "SNS_PLATFORM_APPLICATION_ARN or SNS_TOPIC_ARN "
                "(or provide an SNS Endpoint ARN as device_token)."
            )

    def send(self, message: PushMessage) -> dict[str, Any]:
        sns = self._get_client()

        # Direct SNS Endpoint ARN tokens need no extra platform-app env var.
        target_arn = ""
        topic_arn = ""
        if message.device_token.startswith("arn:aws:sns:"):
            target_arn = message.device_token
        else:
            self.validate_config()
            if self.platform_application_arn:
                try:
                    endpoint_resp = sns.create_platform_endpoint(
                        PlatformApplicationArn=self.platform_application_arn,
                        Token=message.device_token,
                    )
                    target_arn = endpoint_resp["EndpointArn"]
                except (BotoCoreError, ClientError, KeyError) as exc:
                    raise RuntimeError(
                        f"{self.name} endpoint registration failed: {exc}"
                    ) from exc
            else:
                topic_arn = self.topic_arn

        envelope = {
            "default": f"{message.title}: {message.body}",
            "APNS": json.dumps(
                {
                    "aps": {
                        "alert": {"title": message.title, "body": message.body},
                        "sound": message.sound,
                    },
                    "data": message.data,
                }
            ),
            "APNS_SANDBOX": json.dumps(
                {
                    "aps": {
                        "alert": {"title": message.title, "body": message.body},
                        "sound": message.sound,
                    },
                    "data": message.data,
                }
            ),
        }

        publish_kwargs: dict[str, Any] = {
            "Message": json.dumps(envelope),
            "MessageStructure": "json",
            "Subject": message.title[:100],
        }
        if target_arn:
            publish_kwargs["TargetArn"] = target_arn
        else:
            publish_kwargs["TopicArn"] = topic_arn

        try:
            return sns.publish(**publish_kwargs)
        except (BotoCoreError, ClientError) as exc:
            raise RuntimeError(f"{self.name} publish failed: {exc}") from exc


class DryRunPushProvider(PushNotificationProvider):
    """In-process push provider for local demos and verification."""

    name = "DryRun Push"

    def __init__(self, sink: list[dict[str, Any]] | None = None) -> None:
        self.sink = sink if sink is not None else []

    def validate_config(self) -> None:
        return None

    def send(self, message: PushMessage) -> dict[str, Any]:
        record = {
            "device_token": message.device_token,
            "notification_type": message.notification_type,
            "title": message.title,
            "body": message.body,
            "priority": message.priority,
            "sound": message.sound,
            "data": dict(message.data),
        }
        self.sink.append(record)
        return {"dry_run": True, "delivered": record}


PROVIDER_REGISTRY: dict[str, type[PushNotificationProvider]] = {
    "expo": ExpoPushProvider,
    "webhook": WebhookPushProvider,
    "sns": SnsPushProvider,
    "dry_run": DryRunPushProvider,
}


def register_push_provider(
    name: str,
    provider_cls: type[PushNotificationProvider],
) -> None:
    """Register an alternative push notification provider implementation."""
    normalized = name.strip().lower()
    if not normalized:
        raise ValueError("Provider name must not be empty.")
    PROVIDER_REGISTRY[normalized] = provider_cls


def get_push_provider(provider_name: str | None = None) -> PushNotificationProvider:
    """Instantiate the configured push notification provider."""
    raw_name = (
        os.getenv("PUSH_PROVIDER", DEFAULT_PUSH_PROVIDER)
        if provider_name is None
        else provider_name
    )
    normalized = raw_name.strip().lower() if isinstance(raw_name, str) else ""
    if not normalized:
        raise RuntimeError("PUSH_PROVIDER is unset or empty.")

    provider_cls = PROVIDER_REGISTRY.get(normalized)
    if provider_cls is None:
        supported = ", ".join(sorted(PROVIDER_REGISTRY.keys()))
        raise RuntimeError(
            f"Unsupported PUSH_PROVIDER '{raw_name}'. Supported providers: {supported}."
        )
    return provider_cls()


def compose_push_message(event: dict[str, Any], device_token: str) -> PushMessage:
    """Validate notification type and compose a distinct PushMessage for the event."""
    notification_type = event.get("notification_type")
    if not isinstance(notification_type, str) or notification_type.strip() not in VALID_NOTIFICATION_TYPES:
        raise ValueError(
            f"Unsupported notification_type: {notification_type!r}. "
            f"Expected one of: {', '.join(VALID_NOTIFICATION_TYPES)}."
        )
    normalized_type = notification_type.strip()

    medication_name = _read_clean_str(event.get("medication_name"), "your medication")
    dosage = _read_clean_str(event.get("dosage"), "as prescribed")
    medication_id = _read_clean_str(event.get("medication_id"), "")
    scheduled_time = _read_clean_str(event.get("scheduled_time"), "")
    expiry_date = _read_clean_str(event.get("expiry_date"), "")

    if normalized_type == "medication":
        title = "Aerion Medication Reminder"
        if scheduled_time:
            body = (
                f"It's time to take {medication_name} ({scheduled_time}). "
                f"Dosage: {dosage}."
            )
        else:
            body = f"It's time to take {medication_name}. Dosage: {dosage}."
    elif normalized_type == "expiry":
        title = "Aerion Expiry Alert"
        body = (
            f"Your {medication_name} (Dosage: {dosage}) expires today. "
            "Please replace it before continuing use."
        )
    else:
        title = "Aerion Test Alarm"
        body = (
            f"Test notification for {medication_name} (Dosage: {dosage}). "
            "Your EventBridge alarm notification system is working!"
        )

    data: dict[str, str] = {
        "type": normalized_type,
        "notification_type": normalized_type,
        "medication_id": medication_id,
        "medication_name": medication_name,
        "dosage": dosage,
    }
    if scheduled_time:
        data["scheduled_time"] = scheduled_time
    if expiry_date:
        data["expiry_date"] = expiry_date

    return PushMessage(
        device_token=device_token,
        notification_type=normalized_type,
        title=title,
        body=body,
        data=data,
        priority="high",
        sound="default",
    )


def dispatch_notification(
    event: dict[str, Any],
    provider: PushNotificationProvider | None = None,
) -> dict[str, Any]:
    """Validate event, compose notification, and dispatch via push provider."""
    if not isinstance(event, dict):
        raise ValueError("Alarm event payload must be a JSON object.")

    # Device token must be checked first, before composing notifications or reading config.
    raw_token = event.get("device_token")
    if not isinstance(raw_token, str) or not raw_token.strip():
        raise ValueError("Device registration token ('device_token') is missing or empty.")
    device_token = raw_token.strip()

    message = compose_push_message(event=event, device_token=device_token)
    active_provider = provider if provider is not None else get_push_provider()

    if not (
        isinstance(active_provider, SnsPushProvider)
        and message.device_token.startswith("arn:aws:sns:")
    ):
        active_provider.validate_config()

    provider_response = active_provider.send(message)

    return {
        "success": True,
        "provider": active_provider.name,
        "notification_type": message.notification_type,
        "medication_id": message.data["medication_id"],
        "medication_name": message.data["medication_name"],
        "provider_response": provider_response,
    }


def lambda_handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    """AWS Lambda entry point triggered by Amazon EventBridge Scheduler."""
    return dispatch_notification(event=event)
