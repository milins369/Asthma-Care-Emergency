"""View opt-in Aerion question analytics stored under an S3 prefix."""
from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

import boto3


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Summarise Aerion's opt-in FAQ question logs.")
    parser.add_argument("--bucket", default="asthma-ai-agent-milin-2026")
    parser.add_argument("--prefix", default="analytics/questions/")
    parser.add_argument("--region", default="ap-southeast-2")
    parser.add_argument("--profile", default="asthma-agent-dev")
    parser.add_argument("--days", type=int, default=30, help="Look back this many days (default: 30).")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.days < 1:
        raise SystemExit("--days must be at least 1")

    try:
        session = boto3.Session(profile_name=args.profile) if args.profile.lower() != "none" else boto3.Session()
        s3 = session.client("s3", region_name=args.region)
        paginator = s3.get_paginator("list_objects_v2")
    except Exception as exc:
        raise SystemExit(f"Could not initialise AWS access: {type(exc).__name__}") from exc

    cutoff = datetime.now(timezone.utc) - timedelta(days=args.days)
    events: list[dict[str, Any]] = []
    pages = paginator.paginate(Bucket=args.bucket, Prefix=args.prefix.rstrip("/") + "/")

    for page in pages:
        for item in page.get("Contents", []):
            key = item.get("Key", "")
            if not key.endswith(".json"):
                continue
            try:
                obj = s3.get_object(Bucket=args.bucket, Key=key)
                event = json.loads(obj["Body"].read().decode("utf-8"))
                timestamp = datetime.fromisoformat(str(event.get("timestamp_utc", "")).replace("Z", "+00:00"))
                if timestamp.tzinfo is None:
                    timestamp = timestamp.replace(tzinfo=timezone.utc)
                if timestamp >= cutoff:
                    events.append(event)
            except Exception as exc:
                print(f"Skipping unreadable event {key}: {type(exc).__name__}")

    print(f"\nAERION QUESTION INSIGHTS — last {args.days} days")
    print(f"Questions with analytics consent: {len(events)}")
    if not events:
        print("No opt-in question records found for this period.")
        print("Check analytics_opt_in=true, S3 write permissions, bucket, and prefix.")
        return 0

    topics = Counter(str(e.get("topic", "unknown")) for e in events)
    needs = Counter(str(e.get("expressed_information_need", "unknown")) for e in events)
    questions = Counter(str(e.get("question_redacted", "[empty]")) for e in events)
    gaps = [e for e in events if e.get("answer_status") == "possible_knowledge_gap"]

    print("\nTOP QUESTION THEMES")
    for label, count in topics.most_common():
        print(f"  {label}: {count}")

    print("\nEXPRESSED INFORMATION NEEDS (not psychological profiles)")
    for label, count in needs.most_common():
        print(f"  {label}: {count}")

    print("\nMOST REPEATED QUESTIONS")
    for question, count in questions.most_common(20):
        print(f"  [{count}x] {question}")

    print(f"\nPOSSIBLE KNOWLEDGE GAPS: {len(gaps)}")
    seen: set[str] = set()
    for event in gaps:
        question = str(event.get("question_redacted", "[empty]"))
        if question not in seen:
            print(f"  - {question}")
            seen.add(question)

    print("\nNote: logs are opt-in and contain redacted question text plus broad topic labels.")
    print("Review and verify proposed FAQ additions against trusted medical sources before publishing.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
