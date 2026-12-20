"""Smoke test Strands Agents with OpenRouter and NVIDIA Nemotron.

Run from the project's activated virtual environment:
    python strands_smoke_test.py

The script verifies both a model response and an actual Strands tool call.
"""

from __future__ import annotations

import os
import sys
import traceback

from strands import Agent, tool
from strands.models.openai import OpenAIModel

MODEL_ID = "nvidia/nemotron-3-ultra-550b-a55b:free"
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"

_tool_was_called = False


@tool
def confirm_strands_tool() -> str:
    """Return a fixed confirmation value to verify Strands tool execution."""
    global _tool_was_called
    _tool_was_called = True
    return "STRANDS_TOOL_CONFIRMED_2026"


def main() -> int:
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        print("ERROR: OPENROUTER_API_KEY is not available in this terminal.", file=sys.stderr)
        return 1

    print(f"Model: {MODEL_ID}")
    print("Provider: OpenRouter (OpenAI-compatible API)")
    print("Initializing Strands Agent...")

    try:
        model = OpenAIModel(
            client_args={
                "api_key": api_key,
                "base_url": OPENROUTER_BASE_URL,
            },
            model_id=MODEL_ID,
            params={
                "temperature": 0,
                "max_tokens": 300,
            },
        )

        agent = Agent(
            model=model,
            tools=[confirm_strands_tool],
            system_prompt=(
                "You are testing Strands tool execution. You MUST call the "
                "confirm_strands_tool before answering. Do not guess or "
                "invent its return value. After calling it, report the exact "
                "value returned by the tool in one sentence."
            ),
        )

        print("Sending test prompt...\n")
        result = agent(
            "Call confirm_strands_tool now, then report its exact returned value."
        )

        print("--- AGENT RESPONSE ---")
        print(result)
        print("\n--- TEST SUMMARY ---")
        print(f"MODEL_RESPONSE_RECEIVED: {bool(str(result).strip())}")
        print(f"STRANDS_TOOL_EXECUTED: {_tool_was_called}")

        if _tool_was_called and str(result).strip():
            print("RESULT: STRANDS + OPENROUTER + NEMOTRON TOOL TEST PASSED")
            return 0

        print("RESULT: INCOMPLETE — inspect the response above.")
        return 2

    except Exception as exc:  # show the actual SDK/provider error for diagnosis
        print(f"STRANDS TEST FAILED: {type(exc).__name__}: {exc}", file=sys.stderr)
        traceback.print_exc()
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
