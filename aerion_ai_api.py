"""FastAPI HTTP bridge exposing Aerion's DynamoDB-backed FAQ chatbot and voicebot.

Strictly reuses the existing modules WITHOUT modifying them:
  - chatbot3_with_question_analytics_dynamodb.py
  - voicebot_dynamodb.py
  - aerion_dynamodb.py

Endpoints:
  GET    /health                   -> liveness + KB status
  POST   /chat                     -> Strands FAQ answer + S3 analytics + DynamoDB CHATBOT item
  POST   /voice/start              -> create voice session + return EN/HI language prompt WAVs
  POST   /voice/{session_id}/turn  -> upload 16kHz PCM WAV, transcribe, S3 upload, next prompt WAV
                                      (final turn writes session.json, transcript, DynamoDB VOICE item)
  DELETE /voice/{session_id}       -> cancel/clean up an active voice session

Run:
  .\\.venv\\Scripts\\python.exe -m uvicorn aerion_ai_api:app --host 0.0.0.0 --port 8020
"""

from __future__ import annotations

import base64
import io
import logging
import os
import sqlite3
import tempfile
import threading
import uuid
import wave
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple


def _load_dotenv_file(env_path: Optional[Path] = None) -> None:
    """Zero-dependency .env loader; existing shell/container env vars always take precedence."""
    path = env_path or (Path(__file__).resolve().parent / ".env")
    if not path.is_file():
        return
    try:
        for raw_line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and val and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


_load_dotenv_file()


def _bootstrap_aws_credentials_from_env() -> None:
    """Materialize the `asthma-agent-dev` shared profile from env vars inside containers."""
    key_id = os.getenv("ASTHMA_AWS_ACCESS_KEY_ID", "").strip()
    secret = os.getenv("ASTHMA_AWS_SECRET_ACCESS_KEY", "").strip()
    if not (key_id and secret):
        return
    try:
        creds_path = Path(
            os.getenv("AWS_SHARED_CREDENTIALS_FILE", str(Path.home() / ".aws" / "credentials"))
        )
        existing = creds_path.read_text(encoding="utf-8", errors="ignore") if creds_path.is_file() else ""
        if "[asthma-agent-dev]" in existing:
            return
        creds_path.parent.mkdir(parents=True, exist_ok=True)
        block = (
            "[asthma-agent-dev]\n"
            f"aws_access_key_id = {key_id}\n"
            f"aws_secret_access_key = {secret}\n"
        )
        token = os.getenv("ASTHMA_AWS_SESSION_TOKEN", "").strip()
        if token:
            block += f"aws_session_token = {token}\n"
        content = (existing.rstrip() + "\n\n" + block) if existing.strip() else block
        creds_path.write_text(content, encoding="utf-8")
        try:
            os.chmod(creds_path, 0o600)
        except Exception:
            pass
    except Exception:
        pass


_bootstrap_aws_credentials_from_env()

import boto3
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

import aerion_dynamodb
import chatbot3_with_question_analytics_dynamodb as faq_bot
import voicebot_dynamodb as vb

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("aerion.ai_api")

DEFAULT_QUESTION_ORDER = (
    "symptoms_today",
    "symptom_triggers",
    "missed_activities",
    "sleep_quality",
    "preventive_meds",
    "missed_meds_reason",
    "quick_relief_inhaler",
    "asthma_attack",
    "peak_flow",
)

DEFAULT_TICKED_ITEMS = {
    "en": ["coughing", "wheezing", "shortness of breath"],
    "hi": ["खांसी", "घरघराहट", "सांस फूलना"],
}

_voice_lock = threading.Lock()
_faq_model_lock = threading.Lock()
_voice_ready = False
_sessions: Dict[str, Dict[str, Any]] = {}
_internal_db_lock = threading.Lock()
INTERNAL_DB_PATH = os.getenv("AERION_INTERNAL_DB", "aerion_internal.db")

FAQ_FREE_MODEL_CHAIN: Tuple[str, ...] = (
    "nvidia/nemotron-3.5-lightning:free",
    "nvidia/nemotron-3.5-super-vl:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "z-ai/glm-5.3:free",
)

REPORT_FREE_MODEL_CHAIN: Tuple[str, ...] = (
    "nvidia/nemotron-3.5-super-vl:free",
    "nvidia/nemotron-3.5-lightning:free",
    "z-ai/glm-5.3:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "liquid/lfm-3-1.7b:free",
)

REPORT_COOLDOWN_SECONDS = 24 * 60 * 60
ACTIVITIES_TABLE_NAME = os.getenv("ACTIVITIES_TABLE", aerion_dynamodb.TABLE_NAME)
WEARABLE_TABLE_NAME = os.getenv("WEARABLE_TABLE", "Aerion_Wearable_Alerts")

WEARABLE_AWS_REGION = os.getenv("WEARABLE_AWS_REGION", "ap-southeast-2")
WEARABLE_EVENT_BUS = os.getenv("EVENT_BUS", "Aerion-Wearable-Bus")
WEARABLE_LOW_BPM = 65
WEARABLE_HIGH_BPM = 105
WEARABLE_LOW_SPO2 = 96
WEARABLE_CRITICAL_SPO2 = 90


def _get_internal_db() -> sqlite3.Connection:
    conn = sqlite3.connect(INTERNAL_DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """CREATE TABLE IF NOT EXISTS medication_adherence (
            id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            medication_id TEXT NOT NULL,
            medication_name TEXT NOT NULL,
            dosage_type TEXT,
            scheduled_time TEXT,
            scheduled_date TEXT,
            action TEXT NOT NULL,
            on_time INTEGER NOT NULL,
            delay_minutes REAL,
            completed_at TEXT NOT NULL,
            source TEXT DEFAULT 'app'
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS wearable_alerts_log (
            event_id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            event_timestamp TEXT NOT NULL,
            event_type TEXT NOT NULL,
            parameter TEXT NOT NULL,
            measured_value REAL NOT NULL,
            threshold REAL NOT NULL,
            severity TEXT NOT NULL,
            device TEXT,
            device_model TEXT,
            eventbridge_sent INTEGER NOT NULL,
            publish_error TEXT
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS patient_reports (
            patient_id TEXT PRIMARY KEY,
            language TEXT NOT NULL,
            generated_at TEXT NOT NULL,
            next_available_at TEXT NOT NULL,
            model_used TEXT,
            report_json TEXT NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS voice_daily_usage (
            patient_id TEXT NOT NULL,
            local_date TEXT NOT NULL,
            count INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (patient_id, local_date)
        )"""
    )
    conn.commit()
    return conn


VOICE_DAILY_LIMIT = 2


def _today_local_date() -> str:
    return datetime.now().astimezone().strftime("%Y-%m-%d")


def _get_voice_daily_count(patient_id: str, date_str: Optional[str] = None) -> int:
    target_date = date_str or _today_local_date()
    sqlite_count = 0
    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            row = conn.execute(
                "SELECT count FROM voice_daily_usage WHERE patient_id = ? AND local_date = ?",
                (patient_id, target_date),
            ).fetchone()
            if row:
                sqlite_count = int(row["count"])
        finally:
            conn.close()

    # Cross-check DynamoDB today's VOICE count (read-only) so limits survive restarts
    ddb_count = 0
    try:
        from boto3.dynamodb.conditions import Key
        profile = os.getenv("AERION_AWS_PROFILE") or os.getenv("AWS_PROFILE")
        region = os.getenv("AWS_REGION", WEARABLE_AWS_REGION)
        sess = (
            boto3.Session(profile_name=profile, region_name=region)
            if profile and profile.lower() not in {"none", "default", "role"}
            else boto3.Session(region_name=region)
        )
        table = sess.resource("dynamodb").Table(ACTIVITIES_TABLE_NAME)
        resp = table.query(
            KeyConditionExpression=Key("PK").eq(f"PATIENT#{patient_id}")
            & Key("SK").begins_with(f"DAY#{target_date}#"),
            Limit=50,
        )
        ddb_count = sum(
            1
            for it in resp.get("Items", [])
            if str(it.get("activity_type") or "").upper() == "VOICE"
        )
    except Exception:
        ddb_count = 0
    return max(sqlite_count, ddb_count)


def _increment_voice_daily_count(patient_id: str, date_str: Optional[str] = None) -> int:
    target_date = date_str or _today_local_date()
    now_iso = datetime.now(timezone.utc).isoformat()
    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            row = conn.execute(
                "SELECT count FROM voice_daily_usage WHERE patient_id = ? AND local_date = ?",
                (patient_id, target_date),
            ).fetchone()
            new_count = (int(row["count"]) if row else 0) + 1
            conn.execute(
                """INSERT OR REPLACE INTO voice_daily_usage
                   (patient_id, local_date, count, updated_at)
                   VALUES (?, ?, ?, ?)""",
                (patient_id, target_date, new_count, now_iso),
            )
            conn.commit()
            return new_count
        finally:
            conn.close()


# ============================================================
# STARTUP & KNOWLEDGE BASE LOADING
# ============================================================

def _load_faq_rag() -> Tuple[faq_bot.MarkdownRAG, str]:
    source = os.getenv("ASTHMA_SOURCE", "s3").strip().lower()
    bucket = os.getenv("ASTHMA_S3_BUCKET", faq_bot.DEFAULT_S3_BUCKET).strip()
    key = os.getenv("ASTHMA_S3_KEY", faq_bot.DEFAULT_S3_KEY).strip()
    region = os.getenv("AWS_REGION", faq_bot.DEFAULT_AWS_REGION).strip()
    profile = os.getenv("AWS_PROFILE", faq_bot.DEFAULT_AWS_PROFILE).strip()

    if source == "s3":
        try:
            text, label = faq_bot.load_s3_markdown(
                bucket=bucket,
                key=key,
                region=region,
                profile=profile or None,
            )
            return faq_bot.MarkdownRAG(md_text=text, source_label=label), label
        except Exception as exc:
            logger.warning(
                "Could not load S3 KB (%s); falling back to local Markdown if present.",
                type(exc).__name__,
            )

    md_path = Path(os.getenv("ASTHMA_FAQ_MD", str(faq_bot.DEFAULT_MD_PATH))).expanduser()
    rag = faq_bot.MarkdownRAG(md_path=md_path)
    return rag, str(md_path.resolve())


def _ensure_voice_initialized() -> None:
    global _voice_ready
    if _voice_ready:
        return
    with _voice_lock:
        if _voice_ready:
            return
        logger.info("Initializing voicebot_dynamodb models...")
        vb.MODEL_PATHS = vb.ensure_models()
        _voice_ready = True
        logger.info("Voicebot models ready.")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    try:
        rag, label = _load_faq_rag()
        app.state.rag = rag
        app.state.kb_source = label
        app.state.kb_error = None
        logger.info("FAQ KB loaded: %s (%d chunks)", label, len(rag.chunks))
    except Exception as exc:
        app.state.rag = None
        app.state.kb_source = ""
        app.state.kb_error = f"{type(exc).__name__}: {exc}"
        logger.error("Failed to load FAQ KB at startup: %s", app.state.kb_error)

    if os.getenv("AERION_PRELOAD_VOICE", "0") == "1":
        try:
            _ensure_voice_initialized()
        except Exception as exc:
            logger.error("Failed to preload voice models: %s", type(exc).__name__)
    yield


app = FastAPI(
    title="Aerion AI & Voice API",
    description=(
        "FastAPI bridge exposing Aerion's DynamoDB-linked Strands FAQ chatbot "
        "and offline Hindi/English voice check-in backend for the React Native app."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins = [
    origin.strip()
    for origin in os.getenv("AERION_CORS_ORIGINS", "*").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


# ============================================================
# CHATBOT SCHEMAS & ENDPOINTS
# ============================================================

class ChatRequest(BaseModel):
    patient_id: str = Field(..., description="Unique 6-digit patient ID.")
    question: str = Field(..., min_length=1, max_length=2000)
    log_questions: bool = Field(
        default=os.getenv("AERION_LOG_QUESTIONS", "1") == "1",
        description="Save redacted analytics to S3 and log CHATBOT activity to DynamoDB.",
    )

    @field_validator("patient_id")
    @classmethod
    def check_patient_id(cls, value: str) -> str:
        return aerion_dynamodb.validate_patient_id(value)

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("question must not be blank")
        return cleaned


class ChatResponse(BaseModel):
    answer: str
    patient_id: str
    tool_calls: int
    answer_status: str
    analytics_logged: bool
    model: str = faq_bot.MODEL_ID


@app.get("/health")
def health(request: Request) -> Dict[str, Any]:
    rag: Optional[faq_bot.MarkdownRAG] = getattr(request.app.state, "rag", None)
    return {
        "status": "ok",
        "service": "Aerion AI & Voice API",
        "kb_loaded": rag is not None,
        "kb_source": getattr(request.app.state, "kb_source", ""),
        "kb_chunks": len(rag.chunks) if rag is not None else 0,
        "voice_ready": _voice_ready,
    }


def _call_openrouter_chat(
    *,
    api_key: str,
    model_id: str,
    messages: List[Dict[str, str]],
    max_tokens: int = 1200,
    temperature: float = 0.3,
    timeout_sec: int = 25,
    disable_reasoning: bool = False,
) -> str:
    import json as _json
    import urllib.request as _urlreq

    body_dict: Dict[str, Any] = {
        "model": model_id,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    if disable_reasoning:
        if "nemotron" in model_id.lower():
            body_dict["reasoning"] = {"enabled": False}
        elif "glm" in model_id.lower():
            body_dict["reasoning"] = {"effort": "low"}

    req = _urlreq.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=_json.dumps(body_dict).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://aerion.local",
            "X-Title": "Aerion Asthma Care",
        },
        method="POST",
    )
    with _urlreq.urlopen(req, timeout=timeout_sec) as resp:
        data = _json.loads(resp.read().decode("utf-8"))
    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message") or {}
    content = (msg.get("content") or "").strip()
    if not content:
        raise RuntimeError(f"Empty content from model {model_id}")
    return content


_openrouter_rate_limited_until = 0.0


def _synthesize_faq_from_rag(rag: faq_bot.MarkdownRAG, question: str) -> Tuple[str, int]:
    """Instant grounded FAQ answer synthesizer directly from the loaded asthma guide chunks."""
    import re as _re

    try:
        retrieved = rag.retrieve(question, top_k=3)
    except Exception:
        retrieved = []
    if not retrieved:
        return faq_bot.DENIAL_MESSAGE, 0

    top_score = float(getattr(retrieved[0], "score", 0.0) or 0.0)
    q_low = question.lower()
    # Reject clearly off-topic questions (e.g., matching only a year like "2022")
    domain_terms = (
        "asthma", "inhaler", "breath", "breathing", "lung", "airway", "wheez",
        "cough", "trigger", "dust", "smoke", "pollen", "aqi", "spo2", "oxygen",
        "heart", "bpm", "med", "medicine", "medication", "steroid", "salbutamol",
        "albuterol", "rescue", "controller", "reliever", "preventer", "spacer",
        "attack", "flare", "allergy", "allergic", "symptom", "chest", "tight",
        "doctor", "nebulizer", "exercise", "cold air", "mold", "pet", "peak flow",
    )
    has_domain_term = any(t in q_low for t in domain_terms)
    if (not has_domain_term) or (top_score > 0 and top_score < 0.14):
        return faq_bot.DENIAL_MESSAGE, 0

    parts: List[str] = []
    seen: set = set()
    for item in retrieved[:2]:
        chunk = getattr(item, "chunk", item)
        raw = str(getattr(chunk, "content", "") or "").strip()
        if not raw:
            continue
        # Clean markdown lines, unwrap hard line-breaks inside paragraphs, strip source/ref artifacts
        lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
        cleaned_lines: List[str] = []
        for ln in lines:
            if _re.match(r"^(?:sources?|references?|see also|http|www\.|#>)", ln, flags=_re.I):
                continue
            ln = _re.sub(r"^#{1,6}\s*", "", ln)
            ln = _re.sub(r"https?://\S+|www\.\S+", "", ln)
            ln = _re.sub(r"\[\s*\d+(?:\s*,\s*\d+)*\s*\]", "", ln)
            ln = _re.sub(r"\b[\w-]+\.(md|txt|json|pdf)\b", "", ln, flags=_re.I)
            ln = ln.strip()
            if ln and ln.lower() not in seen:
                seen.add(ln.lower())
                cleaned_lines.append(ln)
        if cleaned_lines:
            joined = " ".join(cleaned_lines)
            joined = _re.sub(r"\s{2,}", " ", joined).strip()
            # Ensure answer starts cleanly on a capitalized sentence if chunk split mid-sentence
            if joined and joined[0].islower():
                joined = joined[0].upper() + joined[1:]
            # Keep concise, complete sentences
            if len(joined) > 650:
                cut = joined.rfind(". ", 0, 650)
                joined = joined[: cut + 1] if cut > 220 else joined[:647].rstrip() + "..."
            parts.append(joined)

    if not parts:
        return faq_bot.DENIAL_MESSAGE, 0
    return "\n\n".join(parts), len(retrieved)


def _answer_faq_with_fallback(
    rag: faq_bot.MarkdownRAG,
    api_key: str,
    question: str,
) -> Tuple[str, int, str]:
    import time as _time
    global _openrouter_rate_limited_until

    now_mono = _time.monotonic()
    # If OpenRouter recently returned 429 (free daily/minute quota exhausted), respond instantaneously from RAG!
    if api_key and now_mono >= _openrouter_rate_limited_until:
        custom_model = os.getenv("AERION_FAQ_MODEL", "").strip()
        candidates: List[str] = []
        if custom_model:
            candidates.append(custom_model)
        for m in FAQ_FREE_MODEL_CHAIN[:2]:
            if m not in candidates:
                candidates.append(m)

        # Fast grounded RAG call first (1 turn, 6s cap — no 60s Strands retry storm)
        try:
            retrieved = rag.retrieve(question, top_k=4)
        except Exception:
            retrieved = []
        if retrieved:
            context_blocks = []
            for item in retrieved:
                chunk = getattr(item, "chunk", item)
                txt = str(getattr(chunk, "content", "") or "").strip()
                if txt:
                    context_blocks.append(txt)
            context_text = "\n\n".join(context_blocks)[:4000]
            messages = [
                {
                    "role": "system",
                    "content": (
                        "You are Aerion's warm, concise asthma FAQ assistant. Answer clearly using ONLY "
                        "the provided guide text. Never mention chunks, sections, line numbers, file names, "
                        "URLs, or sources. If not covered, say you are not aware of that and suggest consulting a doctor."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Guide:\n{context_text}\n\nQuestion: {question}",
                },
            ]
            for model_id in candidates:
                try:
                    text = _call_openrouter_chat(
                        api_key=api_key,
                        model_id=model_id,
                        messages=messages,
                        max_tokens=450,
                        temperature=0.25,
                        timeout_sec=8,
                        disable_reasoning=True,
                    )
                    if text and text.strip():
                        return text.strip(), len(retrieved), f"{model_id} (fast-rag)"
                except Exception as exc:
                    err_str = str(exc)
                    if "429" in err_str or "Too Many Requests" in err_str:
                        _openrouter_rate_limited_until = now_mono + 180.0
                        logger.warning("OpenRouter rate-limited (429); switching to instant RAG guide for 180s")
                        break
                    logger.warning("Fast FAQ attempt failed on %s (%s)", model_id, type(exc).__name__)

    # Backup: try Google AI Studio (Gemini) API key from .env before instant RAG fallback
    gemini_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if gemini_key:
        try:
            retrieved_g = rag.retrieve(question, top_k=4)
        except Exception:
            retrieved_g = []
        if retrieved_g:
            ctx_g = "\n\n".join(
                str(getattr(getattr(item, "chunk", item), "content", "") or "").strip()
                for item in retrieved_g
            )[:4000]
            sys_g = (
                "You are Aerion's warm, concise asthma FAQ assistant. Answer clearly using ONLY "
                "the provided guide text. Never mention chunks, sections, line numbers, file names, "
                "URLs, or sources. If not covered, say you are not aware of that and suggest consulting a doctor."
            )
            usr_g = f"Guide:\n{ctx_g}\n\nQuestion: {question}"
            for gem_model in ("gemini-2.0-flash", "gemini-1.5-flash"):
                try:
                    gem_text = _call_google_ai_studio(
                        api_key=gemini_key,
                        system_prompt=sys_g,
                        user_prompt=usr_g,
                        model_id=gem_model,
                    )
                    if gem_text and gem_text.strip():
                        return gem_text.strip(), len(retrieved_g), f"google-ai-studio/{gem_model}"
                except Exception as exc:
                    logger.warning("Gemini FAQ backup failed on %s (%s)", gem_model, type(exc).__name__)

    answer, tool_count = _synthesize_faq_from_rag(rag, question)
    return answer, tool_count, "aerion-instant-rag"


@app.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest, request: Request) -> ChatResponse:
    rag: Optional[faq_bot.MarkdownRAG] = getattr(request.app.state, "rag", None)
    if rag is None:
        raise HTTPException(
            status_code=503,
            detail="FAQ knowledge base is not loaded on the server.",
        )

    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()

    try:
        answer, tool_calls, model_used = _answer_faq_with_fallback(
            rag=rag,
            api_key=api_key,
            question=payload.question,
        )
    except Exception as exc:
        logger.error("FAQ agent error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="The FAQ assistant is temporarily busy. Please try again in a few seconds.",
        ) from exc

    lowered = answer.casefold()
    gap_markers = (
        "i am not aware of that",
        "not covered in the knowledge base",
        "i don't have enough information",
    )
    answer_status = (
        "possible_knowledge_gap"
        if any(marker in lowered for marker in gap_markers)
        else "answered"
    )

    analytics_logged = False
    if payload.log_questions:
        source = os.getenv("ASTHMA_SOURCE", "s3").strip().lower()
        bucket = os.getenv("ASTHMA_S3_BUCKET", faq_bot.DEFAULT_S3_BUCKET).strip()
        region = os.getenv("AWS_REGION", faq_bot.DEFAULT_AWS_REGION).strip()
        profile = os.getenv("AWS_PROFILE", faq_bot.DEFAULT_AWS_PROFILE).strip()
        # Log asynchronously in background thread so patient FAQ answers return instantaneously!
        import threading as _threading
        def _bg_log():
            try:
                faq_bot._log_question_analytics(
                    payload.question,
                    answer,
                    0 if answer == faq_bot.DENIAL_MESSAGE else max(tool_calls, 1),
                    source=source,
                    bucket=bucket,
                    region=region,
                    profile=profile,
                    patient_id=payload.patient_id,
                )
            except Exception as exc:
                logger.warning("Analytics/DynamoDB logging warning (%s)", type(exc).__name__)
        _threading.Thread(target=_bg_log, daemon=True).start()
        analytics_logged = True

    # Return clean user-friendly message without leaking internal KB/file/server/chunk/source/link details
    import re as _re
    if "not aware" in answer.casefold() or "not covered" in answer.casefold():
        answer = (
            answer.replace("the knowledge base", "Aerion's asthma guide")
            .replace("knowledge base", "asthma guide")
        )
    answer = _re.sub(r"https?://\S+|www\.\S+", "", answer, flags=_re.IGNORECASE)
    answer = _re.sub(r"s3://\S+", "", answer, flags=_re.IGNORECASE)
    answer = _re.sub(r"hello\s*\(1\)\.md|hello-from-s3\.md", "", answer, flags=_re.IGNORECASE)
    answer = _re.sub(r"\b[\w-]+\.(md|txt|json|pdf)\b", "", answer, flags=_re.IGNORECASE)
    answer = _re.sub(r"\[[^\]]*(?:chunk|lines?|score|section|source|ref|citation|excerpt)[^\]]*\]", "", answer, flags=_re.IGNORECASE)
    answer = _re.sub(r"\[\s*\d+(?:\s*,\s*\d+)*\s*\]", "", answer)
    answer = _re.sub(r"\([^)]*(?:chunk|lines?\s*\d+|score\s*:|section\s*\d+|section\s*:|source\s*:|ref\s*:|citation|excerpt)[^)]*\)", "", answer, flags=_re.IGNORECASE)
    # Remove whole markdown-decorated source/reference/chunk/citation sections or lines (e.g. `> *Source: ...*`, `**Sources:**`, `### References`)
    answer = _re.sub(
        r"(?im)^\s*(?:[>*_#\-•]+\s*)*(?:sources?|references?|chunks?\s+used|citations?|from\s+the\s+(?:document|guide|knowledge\s+base)|retrieved\s+from|based\s+on\s+section)\s*(?:\*|_)*\s*[:\-–—]?.*(?:\n\s*(?:[-*•]|\d+\.)\s+.*)*$",
        "",
        answer,
    )
    answer = _re.sub(
        r"(?im)(?:^|\n)\s*[>*_#\s]*(?:source|sources|reference|references|citation|citations)\s*[:\-–—][\s\S]*$",
        "",
        answer,
    )
    answer = _re.sub(r"(?i)\b(?:according\s+to\s+(?:chunk|section)\s*\d+|based\s+on\s+(?:chunk|section)\s*\d+|chunk\s*#?\d+|excerpt\s*#?\d+|lines?\s*\d+\s*[-–—‑]\s*\d+)\b[,:\s\-–—]*", "", answer)
    answer = _re.sub(r"[ \t]{2,}", " ", answer)
    answer = _re.sub(r"\n{3,}", "\n\n", answer).strip()

    return ChatResponse(
        answer=answer,
        patient_id=payload.patient_id,
        tool_calls=tool_calls,
        answer_status=answer_status,
        analytics_logged=analytics_logged,
        model=model_used,
    )


# ============================================================
# VOICEBOT HELPERS & ENDPOINTS (REUSES voicebot_dynamodb.py)
# ============================================================

def _synthesize_wav_base64(text: str, lang: str) -> str:
    """Synthesize speech using voicebot_dynamodb's Piper voice into base64 WAV."""
    clean_text = " ".join(text.split())
    voice = vb.get_voice(lang)
    try:
        chunks = voice.synthesize(clean_text, syn_config=vb.SynthesisConfig(volume=1.0))
    except TypeError:
        chunks = voice.synthesize(clean_text)

    pieces: List[np.ndarray] = []
    rate = 22050
    for chunk in chunks:
        rate = int(chunk.sample_rate)
        samples = getattr(chunk, "audio_int16_array", None)
        if samples is None:
            samples = np.frombuffer(bytes(chunk.audio_int16_bytes), dtype=np.int16)
        pieces.append(np.array(samples, dtype=np.int16, copy=True))

    if not pieces:
        return ""

    audio = np.concatenate(pieces)
    lead = np.zeros(int(rate * vb.LEAD_SILENCE_SEC), dtype=np.int16)
    tail = np.zeros(int(rate * 0.12), dtype=np.int16)
    pcm = np.concatenate([lead, audio, tail]).tobytes()

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(pcm)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _prompt_item(text: str, lang: str) -> Dict[str, str]:
    return {
        "lang": lang,
        "text": text,
        "audio_base64": _synthesize_wav_base64(text, lang),
    }


def _next_question_key(state: Dict[str, Any], after_index: int) -> Tuple[Optional[str], int]:
    answers: Dict[str, Optional[bool]] = state["answers"]
    texts: Dict[str, Optional[str]] = state["texts"]
    for idx in range(after_index + 1, len(DEFAULT_QUESTION_ORDER)):
        key = DEFAULT_QUESTION_ORDER[idx]
        yes_parent = vb.YES_FOLLOWUPS.get(key)
        if yes_parent is not None and answers.get(yes_parent) is not True:
            texts[key] = None
            continue
        no_parent = vb.NO_FOLLOWUPS.get(key)
        if no_parent is not None and answers.get(no_parent) is not False:
            texts[key] = None
            continue
        return key, idx
    return None, len(DEFAULT_QUESTION_ORDER)


def _question_text(state: Dict[str, Any], key: str) -> str:
    lang = state["language"]
    q_template = vb.SCRIPTS[lang]["questions"][key]
    if key == "symptoms_today":
        ticked = state["ticked_items_by_lang"][lang]
        return q_template.format(ticked_items=", ".join(ticked))
    return q_template


def _finalize_voice_session(
    state: Dict[str, Any],
    *,
    status: str = "COMPLETED",
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    if state.get("_finalized"):
        return state.get("_final_record") or {}
    state["_finalized"] = True

    patient_id: str = state["patient_id"]
    session_id: str = state["session_id"]
    language: Optional[str] = state.get("language")
    raw: Dict[str, str] = state["raw"]
    texts: Dict[str, Optional[str]] = state["texts"]
    answers: Dict[str, Optional[bool]] = state["answers"]
    audio_uris: Dict[str, str] = state["audio_uris"]
    transcript_uris: Dict[str, str] = state["transcript_uris"]
    ticked_map = state.get("ticked_items_by_lang") or DEFAULT_TICKED_ITEMS
    ticked = ticked_map.get(language or "en", DEFAULT_TICKED_ITEMS["en"])

    missed = texts.get("missed_activities") or ""
    extracted = {
        "patient_id": patient_id,
        "session_id": session_id,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "exit_reason": reason,
        "language": language,
        "selected_symptoms_to_check": ticked,
        "experienced_symptoms": answers.get("symptoms_today"),
        "suspected_triggers": texts.get("symptom_triggers"),
        "missed_activities": answers.get("missed_activities"),
        "missed_activities_detail": missed or None,
        "sleep_quality": texts.get("sleep_quality"),
        "took_preventive_meds": answers.get("preventive_meds"),
        "missed_meds_reason": (
            vb.parse_missed_meds_reason(texts["missed_meds_reason"])
            if texts.get("missed_meds_reason")
            else None
        ),
        "used_quick_relief_inhaler": answers.get("quick_relief_inhaler"),
        "had_asthma_attack": answers.get("asthma_attack"),
        "peak_flow": vb.parse_peak_flow(texts.get("peak_flow") or ""),
    }

    record = {
        "extracted_data": extracted,
        "raw_transcripts": raw,
        "s3_audio_files": audio_uris,
        "s3_transcript_files": transcript_uris,
    }

    today_date = datetime.now().astimezone().strftime("%Y-%m-%d")
    session_prefix = f"{vb.S3_PREFIX}/users/{patient_id}/{today_date}/{session_id}"
    filename = f"aerion_{patient_id}_{session_id}.json"
    try:
        Path(filename).write_text(
            json_dumps_pretty(record),
            encoding="utf-8",
        )
    except Exception as exc:
        logger.warning("Local session JSON write warning (%s)", type(exc).__name__)

    transcript_lines = [
        f"Session: {session_id} | Patient: {patient_id} | Language: {language or 'unknown'} | Status: {status}"
    ]
    if reason:
        transcript_lines.append(f"Exit reason: {reason}")
    transcript_lines.extend(f"{key}: {answer_text}" for key, answer_text in raw.items())
    transcript_bytes = ("\n".join(transcript_lines) + "\n").encode("utf-8")
    transcript_key = f"{session_prefix}/session_transcription.txt"
    session_json_key = f"{session_prefix}/session.json"

    if vb.UPLOAD_TO_S3:
        try:
            vb._s3_put(transcript_key, transcript_bytes, "text/plain; charset=utf-8")
            vb._s3_put(session_json_key, json_dumps_pretty(record).encode("utf-8"), "application/json")
        except Exception as exc:
            logger.warning("S3 final session upload warning (%s)", type(exc).__name__)

    try:
        ddb_payload: Dict[str, Any] = {
            "session_id": session_id,
            "status": status,
            "language": language or "unknown",
            "turns_completed": len(raw),
            "transcription": "\n".join(f"{k}: {v}" for k, v in raw.items()),
            "audio_files": audio_uris,
            "transcript_files": transcript_uris,
            "s3_bucket": vb.S3_BUCKET if vb.UPLOAD_TO_S3 else None,
            "s3_transcript_key": transcript_key if vb.UPLOAD_TO_S3 else None,
            "s3_session_key": session_json_key if vb.UPLOAD_TO_S3 else None,
        }
        if reason:
            ddb_payload["exit_reason"] = reason
        aerion_dynamodb.record_activity(
            patient_id,
            "VOICE",
            ddb_payload,
        )
        record["dynamodb_saved"] = True
    except Exception as exc:
        logger.warning("DynamoDB VOICE write warning (%s)", type(exc).__name__)
        record["dynamodb_saved"] = False

    state["_final_record"] = record
    return record


def json_dumps_pretty(obj: Any) -> str:
    import json
    return json.dumps(obj, indent=2, ensure_ascii=False)


class VoiceStartRequest(BaseModel):
    patient_id: str = Field(..., description="Unique 6-digit patient ID.")
    ticked_items_by_lang: Optional[Dict[str, List[str]]] = None

    @field_validator("patient_id")
    @classmethod
    def check_patient_id(cls, value: str) -> str:
        return aerion_dynamodb.validate_patient_id(value)


@app.get("/voice/quota/{patient_id}")
def voice_quota(patient_id: str) -> Dict[str, Any]:
    try:
        patient_id = aerion_dynamodb.validate_patient_id(patient_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    today = _today_local_date()
    used = _get_voice_daily_count(patient_id, today)
    remaining = max(0, VOICE_DAILY_LIMIT - used)
    return {
        "patient_id": patient_id,
        "date": today,
        "used": used,
        "limit": VOICE_DAILY_LIMIT,
        "remaining": remaining,
        "allowed": used < VOICE_DAILY_LIMIT,
    }


@app.post("/voice/start")
def voice_start(payload: VoiceStartRequest) -> Dict[str, Any]:
    today = _today_local_date()
    used_today = _get_voice_daily_count(payload.patient_id, today)
    if used_today >= VOICE_DAILY_LIMIT:
        raise HTTPException(
            status_code=429,
            detail="You have completed today's 2 voice check-ins. Please try again tomorrow.",
        )

    try:
        _ensure_voice_initialized()
    except Exception as exc:
        logger.error("Voice initialization failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=503,
            detail="Voice models could not be initialized on the server.",
        ) from exc

    new_count = _increment_voice_daily_count(payload.patient_id, today)
    session_id = f"session-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    ticked = payload.ticked_items_by_lang or DEFAULT_TICKED_ITEMS
    state: Dict[str, Any] = {
        "session_id": session_id,
        "patient_id": payload.patient_id,
        "step": "language_choice",
        "step_index": -1,
        "language": None,
        "ticked_items_by_lang": {
            "en": list(ticked.get("en") or DEFAULT_TICKED_ITEMS["en"]),
            "hi": list(ticked.get("hi") or DEFAULT_TICKED_ITEMS["hi"]),
        },
        "raw": {},
        "texts": {},
        "answers": {},
        "audio_uris": {},
        "transcript_uris": {},
    }
    _sessions[session_id] = state

    prompts = [
        _prompt_item("Which language would you like to continue in? Please say English.", "en"),
        _prompt_item("हिंदी में जारी रखने के लिए, हिंदी बोलें।", "hi"),
    ]
    return {
        "session_id": session_id,
        "step": "language_choice",
        "language": None,
        "prompts": prompts,
        "is_final": False,
        "auto_end_after_sec": None,
        "daily_used": new_count,
        "daily_limit": VOICE_DAILY_LIMIT,
        "daily_remaining": max(0, VOICE_DAILY_LIMIT - new_count),
    }


@app.post("/voice/{session_id}/turn")
async def voice_turn(
    session_id: str,
    patient_id: str = Form(...),
    audio: UploadFile = File(...),
) -> Dict[str, Any]:
    try:
        patient_id = aerion_dynamodb.validate_patient_id(patient_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    state = _sessions.get(session_id)
    if state is None:
        raise HTTPException(status_code=404, detail="Voice session not found or already ended.")
    if state["patient_id"] != patient_id:
        raise HTTPException(status_code=403, detail="patient_id does not match this voice session.")

    _ensure_voice_initialized()

    raw_bytes = await audio.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")

    step: str = state["step"]
    session_prefix = f"{vb.S3_PREFIX}/users/{patient_id}/{datetime.now().astimezone():%Y-%m-%d}/{session_id}"
    s3_key = f"{session_prefix}/{step}.wav"
    transcript_key = f"{session_prefix}/{step}.transcript.json"
    s3_uri = f"s3://{vb.S3_BUCKET}/{s3_key}"
    transcript_uri = f"s3://{vb.S3_BUCKET}/{transcript_key}"

    tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    wav_path = tmp.name
    try:
        tmp.write(raw_bytes)
        tmp.close()

        if vb.UPLOAD_TO_S3:
            try:
                s3_uri = vb._s3_put(s3_key, raw_bytes, "audio/wav")
            except Exception as exc:
                logger.warning("S3 WAV upload warning (%s)", type(exc).__name__)
                s3_uri = "upload_failed"

        if step == "language_choice":
            transcript_en = vb.transcribe_wav(wav_path, "en")
            transcript_hi = vb.transcribe_wav(wav_path, "hi")
            lang = vb.detect_language(transcript_en, transcript_hi)
            transcript = transcript_hi if lang == "hi" else transcript_en

            if vb.UPLOAD_TO_S3 and s3_uri != "upload_failed":
                try:
                    transcript_uri = vb._s3_put(
                        transcript_key,
                        vb._transcript_doc(session_id, step, lang, transcript),
                        "application/json",
                    )
                except Exception as exc:
                    logger.warning("S3 transcript upload warning (%s)", type(exc).__name__)

            if not transcript.strip():
                return {
                    "session_id": session_id,
                    "step": "language_choice",
                    "language": None,
                    "transcript": "",
                    "prompts": [
                        _prompt_item("Please say English.", "en"),
                        _prompt_item("कृपया हिंदी बोलें।", "hi"),
                    ],
                    "is_final": False,
                    "auto_end_after_sec": None,
                }

            state["language"] = lang
            next_key, next_idx = _next_question_key(state, -1)
            state["step"] = next_key
            state["step_index"] = next_idx

            prompts = [
                _prompt_item(vb.SCRIPTS[lang]["intro"], lang),
                _prompt_item(_question_text(state, next_key), lang),
            ]
            return {
                "session_id": session_id,
                "step": next_key,
                "language": lang,
                "transcript": transcript,
                "prompts": prompts,
                "is_final": False,
                "auto_end_after_sec": None,
            }

        # Regular check-in question turn
        lang = state["language"]
        transcript = vb.transcribe_wav(wav_path, lang)

        if vb.UPLOAD_TO_S3 and s3_uri != "upload_failed":
            try:
                transcript_uri = vb._s3_put(
                    transcript_key,
                    vb._transcript_doc(session_id, step, lang, transcript),
                    "application/json",
                )
            except Exception as exc:
                logger.warning("S3 transcript upload warning (%s)", type(exc).__name__)

        state["raw"][step] = transcript
        state["texts"][step] = transcript
        state["audio_uris"][step] = s3_uri
        state["transcript_uris"][step] = transcript_uri
        if step in (
            "symptoms_today",
            "missed_activities",
            "preventive_meds",
            "quick_relief_inhaler",
            "asthma_attack",
        ):
            state["answers"][step] = vb.parse_yes_no(transcript)

        next_key, next_idx = _next_question_key(state, state["step_index"])
        if next_key is not None:
            state["step"] = next_key
            state["step_index"] = next_idx
            return {
                "session_id": session_id,
                "step": next_key,
                "language": lang,
                "transcript": transcript,
                "prompts": [_prompt_item(_question_text(state, next_key), lang)],
                "is_final": False,
                "auto_end_after_sec": None,
            }

        # Final turn — upload session record, write DynamoDB VOICE activity, return sign-off
        signoff_text = vb.SCRIPTS[lang]["patient_motivation_and_signoff"]
        record = _finalize_voice_session(state)
        _sessions.pop(session_id, None)

        return {
            "session_id": session_id,
            "step": "complete",
            "language": lang,
            "transcript": transcript,
            "prompts": [_prompt_item(signoff_text, lang)],
            "is_final": True,
            "auto_end_after_sec": 5,
            "extracted_data": record["extracted_data"],
        }
    finally:
        if os.path.exists(wav_path):
            try:
                os.remove(wav_path)
            except OSError:
                pass


@app.post("/voice/{session_id}/abandon")
async def voice_abandon(
    session_id: str,
    patient_id: str = Form(...),
    reason: str = Form("user_exit"),
    audio: Optional[UploadFile] = File(None),
) -> Dict[str, Any]:
    """Persist an incomplete voice call (including partial recording if present) to S3 + DynamoDB."""
    try:
        patient_id = aerion_dynamodb.validate_patient_id(patient_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    state = _sessions.pop(session_id, None)
    if state is None:
        state = {
            "session_id": session_id,
            "patient_id": patient_id,
            "step": "partial_exit",
            "step_index": -1,
            "language": None,
            "ticked_items_by_lang": DEFAULT_TICKED_ITEMS,
            "raw": {},
            "texts": {},
            "answers": {},
            "audio_uris": {},
            "transcript_uris": {},
        }
    elif state["patient_id"] != patient_id:
        _sessions[session_id] = state
        raise HTTPException(status_code=403, detail="patient_id does not match this voice session.")

    partial_saved = False
    if audio is not None:
        raw_bytes = await audio.read()
        if raw_bytes and len(raw_bytes) > 100:
            step_key = f"{state.get('step') or 'partial'}_partial"
            session_prefix = f"{vb.S3_PREFIX}/users/{patient_id}/{datetime.now().astimezone():%Y-%m-%d}/{session_id}"
            s3_key = f"{session_prefix}/{step_key}.wav"
            transcript_key = f"{session_prefix}/{step_key}.transcript.json"
            s3_uri = f"s3://{vb.S3_BUCKET}/{s3_key}"
            transcript_uri = ""

            if vb.UPLOAD_TO_S3:
                try:
                    s3_uri = vb._s3_put(s3_key, raw_bytes, "audio/wav")
                    partial_saved = True
                except Exception as exc:
                    logger.warning("S3 partial WAV upload warning (%s)", type(exc).__name__)
                    s3_uri = "upload_failed"

            state["audio_uris"][step_key] = s3_uri

            if len(raw_bytes) > 3200:
                tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
                wav_path = tmp.name
                try:
                    tmp.write(raw_bytes)
                    tmp.close()
                    try:
                        _ensure_voice_initialized()
                        lang = state.get("language")
                        if lang in ("en", "hi"):
                            transcript = vb.transcribe_wav(wav_path, lang)
                        else:
                            t_en = vb.transcribe_wav(wav_path, "en")
                            t_hi = vb.transcribe_wav(wav_path, "hi")
                            detected = vb.detect_language(t_en, t_hi)
                            lang = detected
                            state["language"] = detected
                            transcript = t_hi if detected == "hi" else t_en
                        state["raw"][step_key] = transcript
                        state["texts"][step_key] = transcript
                        if vb.UPLOAD_TO_S3 and s3_uri != "upload_failed":
                            transcript_uri = vb._s3_put(
                                transcript_key,
                                vb._transcript_doc(session_id, step_key, lang, transcript),
                                "application/json",
                            )
                            state["transcript_uris"][step_key] = transcript_uri
                    except Exception as exc:
                        logger.warning("Partial transcription warning (%s)", type(exc).__name__)
                finally:
                    if os.path.exists(wav_path):
                        try:
                            os.remove(wav_path)
                        except OSError:
                            pass

    record = _finalize_voice_session(state, status="INCOMPLETE", reason=reason or "user_exit")
    return {
        "saved": bool(record.get("dynamodb_saved")),
        "partial_audio_saved": partial_saved,
        "status": "INCOMPLETE",
        "session_id": session_id,
        "patient_id": patient_id,
        "turns_completed": len(state.get("raw") or {}),
    }


@app.delete("/voice/{session_id}")
def voice_cancel(session_id: str) -> Dict[str, Any]:
    state = _sessions.pop(session_id, None)
    saved_incomplete = False
    if state is not None:
        record = _finalize_voice_session(state, status="INCOMPLETE", reason="cancelled")
        saved_incomplete = bool(record.get("dynamodb_saved"))
    return {
        "cancelled": True,
        "existed": state is not None,
        "saved_incomplete": saved_incomplete,
        "session_id": session_id,
    }


# ============================================================
# WEARABLE ABNORMALITY ALERT BRIDGE (EVENTBRIDGE -> LAMBDA -> DYNAMODB)
# Reuses existing Aerion-Wearable-Bus schema without editing backend/*.py
# ============================================================

class WearableReadingRequest(BaseModel):
    patient_id: str = Field(..., description="Unique 6-digit patient ID.")
    device: str = Field(..., min_length=1, max_length=100)
    device_model: Optional[str] = None
    bpm: Optional[float] = Field(default=None, ge=20, le=260)
    spo2: Optional[float] = Field(default=None, ge=40, le=100)
    stress: Optional[float] = Field(default=None, ge=0, le=100)
    timestamp: Optional[str] = None

    @field_validator("patient_id")
    @classmethod
    def check_patient_id(cls, value: str) -> str:
        return aerion_dynamodb.validate_patient_id(value)


def _ddb_safe_number(value: float) -> int:
    """Serialize wearable vitals as integers so Lambda's boto3 DynamoDB put_item never hits Float TypeError."""
    return int(round(value))


def _evaluate_wearable_thresholds(bpm: Optional[float], spo2: Optional[float]) -> List[Dict[str, Any]]:
    alerts: List[Dict[str, Any]] = []
    if bpm is not None and bpm < WEARABLE_LOW_BPM:
        alerts.append({
            "event_type": "LOW_HEART_RATE",
            "parameter": "bpm",
            "measured_value": _ddb_safe_number(bpm),
            "threshold": int(WEARABLE_LOW_BPM),
            "severity": "WARNING",
        })
    if bpm is not None and bpm > WEARABLE_HIGH_BPM:
        alerts.append({
            "event_type": "HIGH_HEART_RATE",
            "parameter": "bpm",
            "measured_value": _ddb_safe_number(bpm),
            "threshold": int(WEARABLE_HIGH_BPM),
            "severity": "WARNING",
        })
    if spo2 is not None and spo2 < WEARABLE_LOW_SPO2:
        severity = "CRITICAL" if spo2 < WEARABLE_CRITICAL_SPO2 else "WARNING"
        alerts.append({
            "event_type": "LOW_SPO2",
            "parameter": "spo2",
            "measured_value": _ddb_safe_number(spo2),
            "threshold": int(WEARABLE_CRITICAL_SPO2 if severity == "CRITICAL" else WEARABLE_LOW_SPO2),
            "severity": severity,
        })
    return alerts


def _publish_wearable_event(payload: WearableReadingRequest, alert: Dict[str, Any]) -> Tuple[Dict[str, Any], bool, Optional[str]]:
    import json as _json

    event_timestamp = payload.timestamp or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    event_id = str(uuid.uuid4())
    event_data = {
        "event_id": event_id,
        "patient_id": payload.patient_id,
        "event_timestamp": event_timestamp,
        "event_type": alert["event_type"],
        "parameter": alert["parameter"],
        "measured_value": int(alert["measured_value"]),
        "threshold": int(alert["threshold"]),
        "severity": alert["severity"],
        "device": payload.device,
        "device_model": payload.device_model or "",
    }

    sent = False
    publish_error: Optional[str] = None
    try:
        profile = os.getenv("AERION_AWS_PROFILE") or os.getenv("AWS_PROFILE")
        session = (
            boto3.Session(profile_name=profile, region_name=WEARABLE_AWS_REGION)
            if profile
            else boto3.Session(region_name=WEARABLE_AWS_REGION)
        )
        eb = session.client("events", region_name=WEARABLE_AWS_REGION)
        response = eb.put_events(
            Entries=[
                {
                    "Source": "aerion.wearable",
                    "DetailType": "WearableAbnormality",
                    "Detail": _json.dumps(event_data),
                    "EventBusName": WEARABLE_EVENT_BUS,
                }
            ]
        )
        if response.get("FailedEntryCount", 0) > 0:
            publish_error = f"EventBridge rejected entry: {response.get('Entries')}"
        else:
            sent = True
    except Exception as exc:
        publish_error = f"{type(exc).__name__}: {exc}"
        logger.warning("Wearable EventBridge publish warning (%s)", type(exc).__name__)

    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            conn.execute(
                """INSERT OR REPLACE INTO wearable_alerts_log
                (event_id, patient_id, event_timestamp, event_type, parameter,
                 measured_value, threshold, severity, device, device_model,
                 eventbridge_sent, publish_error)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    event_id,
                    payload.patient_id,
                    event_timestamp,
                    alert["event_type"],
                    alert["parameter"],
                    float(alert["measured_value"]),
                    float(alert["threshold"]),
                    alert["severity"],
                    payload.device,
                    payload.device_model or "",
                    1 if sent else 0,
                    publish_error,
                ),
            )
            conn.commit()
        finally:
            conn.close()

    return event_data, sent, publish_error


@app.post("/wearable/readings")
def wearable_readings(payload: WearableReadingRequest) -> Dict[str, Any]:
    alerts = _evaluate_wearable_thresholds(payload.bpm, payload.spo2)
    if not alerts:
        return {
            "success": True,
            "patient_id": payload.patient_id,
            "device": payload.device,
            "alerts_detected": 0,
            "events_published": 0,
            "events": [],
            "publish_errors": [],
        }

    events: List[Dict[str, Any]] = []
    errors: List[str] = []
    published = 0
    for alert in alerts:
        ev, sent, err = _publish_wearable_event(payload, alert)
        events.append(ev)
        if sent:
            published += 1
        elif err:
            errors.append(err)

    return {
        "success": True,
        "patient_id": payload.patient_id,
        "device": payload.device,
        "alerts_detected": len(alerts),
        "events_published": published,
        "events": events,
        "publish_errors": errors,
    }


# ============================================================
# INTERNAL MEDICATION ADHERENCE (STRICTLY NO EVENTBRIDGE)
# ============================================================

class MedicationAdherenceRequest(BaseModel):
    id: Optional[str] = None
    patient_id: str = Field(..., description="Unique 6-digit patient ID.")
    medication_id: str = Field(..., min_length=1, max_length=120)
    medication_name: str = Field(..., min_length=1, max_length=160)
    dosage_type: Optional[str] = ""
    scheduled_time: Optional[str] = ""
    scheduled_date: Optional[str] = ""
    action: str = Field(..., pattern=r"^(taken|missed|snoozed)$")
    on_time: bool = True
    delay_minutes: Optional[float] = None
    completed_at: Optional[str] = None
    source: str = "app"

    @field_validator("patient_id")
    @classmethod
    def check_patient_id(cls, value: str) -> str:
        return aerion_dynamodb.validate_patient_id(value)


@app.post("/medications/adherence")
def record_medication_adherence(payload: MedicationAdherenceRequest) -> Dict[str, Any]:
    record_id = payload.id or str(uuid.uuid4())
    completed_at = payload.completed_at or datetime.now(timezone.utc).isoformat()
    scheduled_date = payload.scheduled_date or datetime.now().astimezone().strftime("%Y-%m-%d")

    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            conn.execute(
                """INSERT OR REPLACE INTO medication_adherence
                (id, patient_id, medication_id, medication_name, dosage_type,
                 scheduled_time, scheduled_date, action, on_time, delay_minutes,
                 completed_at, source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    record_id,
                    payload.patient_id,
                    payload.medication_id,
                    payload.medication_name,
                    payload.dosage_type or "",
                    payload.scheduled_time or "",
                    scheduled_date,
                    payload.action,
                    1 if payload.on_time else 0,
                    payload.delay_minutes,
                    completed_at,
                    payload.source or "app",
                ),
            )
            conn.commit()
        finally:
            conn.close()

    return {
        "saved": True,
        "id": record_id,
        "patient_id": payload.patient_id,
        "action": payload.action,
        "on_time": payload.on_time,
        "eventbridge_called": False,
    }


@app.get("/medications/adherence/{patient_id}")
def get_medication_adherence(patient_id: str, limit: int = 100) -> Dict[str, Any]:
    try:
        patient_id = aerion_dynamodb.validate_patient_id(patient_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    safe_limit = max(1, min(limit, 500))
    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            rows = conn.execute(
                """SELECT * FROM medication_adherence
                   WHERE patient_id = ?
                   ORDER BY completed_at DESC
                   LIMIT ?""",
                (patient_id, safe_limit),
            ).fetchall()
        finally:
            conn.close()

    items = [
        {
            **dict(r),
            "on_time": bool(r["on_time"]),
        }
        for r in rows
    ]
    return {"patient_id": patient_id, "count": len(items), "items": items}


# ============================================================
# DAILY ACTIVITY STATUS (DYNAMODB)
# ============================================================

class DailyActivityStatusRequest(BaseModel):
    patient_id: str = Field(..., description="Unique 6-digit patient ID.")
    activity_type: str = Field(
        ...,
        description="MEDICATION_DAILY_STATUS or BREATHWORK_DAILY_STATUS.",
    )
    date: str = Field(..., description="Local activity date in YYYY-MM-DD format.")
    completed: bool

    @field_validator("patient_id")
    @classmethod
    def check_patient_id(cls, value: str) -> str:
        return aerion_dynamodb.validate_patient_id(value)

    @field_validator("activity_type")
    @classmethod
    def check_activity_type(cls, value: str) -> str:
        cleaned = value.strip().upper()
        allowed = {
            "MEDICATION_DAILY_STATUS",
            "BREATHWORK_DAILY_STATUS",
        }
        if cleaned not in allowed:
            raise ValueError(
                "activity_type must be MEDICATION_DAILY_STATUS "
                "or BREATHWORK_DAILY_STATUS."
            )
        return cleaned

    @field_validator("date")
    @classmethod
    def check_date(cls, value: str) -> str:
        try:
            datetime.strptime(value, "%Y-%m-%d")
        except ValueError as exc:
            raise ValueError("date must use YYYY-MM-DD format.") from exc
        return value


@app.post("/activities/daily-status")
def save_daily_activity_status(
    payload: DailyActivityStatusRequest,
) -> Dict[str, Any]:
    """
    Save one immutable daily YES/NO status per patient, activity, and date.

    The deterministic activity_id and timestamp make the DynamoDB PK/SK
    deterministic, so retries cannot create duplicate daily records.
    """
    activity_id = str(
        uuid.uuid5(
            uuid.NAMESPACE_URL,
            f"aerion:{payload.patient_id}:{payload.activity_type}:{payload.date}",
        )
    )

    # A stable timestamp makes the existing PK/SK format idempotent.
    # UTC midnight is used only as the deterministic record key timestamp.
    activity_timestamp = datetime.strptime(
        payload.date, "%Y-%m-%d"
    ).replace(tzinfo=timezone.utc)

    try:
        item = aerion_dynamodb.record_activity(
            patient_id=payload.patient_id,
            activity_type=payload.activity_type,
            data={"completed": payload.completed},
            activity_id=activity_id,
            timestamp=activity_timestamp,
        )
        return {
            "saved": True,
            "duplicate": False,
            "activity_id": item["activity_id"],
            "activity_type": payload.activity_type,
            "completed": payload.completed,
            "date": payload.date,
        }

    except Exception as exc:
        error_response = getattr(exc, "response", {})
        error_code = (
            error_response.get("Error", {}).get("Code")
            if isinstance(error_response, dict)
            else None
        )

        if error_code == "ConditionalCheckFailedException":
            return {
                "saved": False,
                "duplicate": True,
                "activity_id": activity_id,
                "activity_type": payload.activity_type,
                "completed": payload.completed,
                "date": payload.date,
                "message": "Daily status already exists; existing record was not changed.",
            }

        logger.exception("Daily activity DynamoDB write failed.")
        raise HTTPException(
            status_code=500,
            detail="Could not save daily activity status to DynamoDB.",
        ) from exc


# ============================================================
# COMPASSIONATE 24-HOUR AI HEALTH REPORT (BOTH DYNAMODB TABLES)
# ============================================================

AERION_REPORT_SYSTEM_PROMPT = """You are Aerion AI, a compassionate and supportive
health and wellness reporting assistant.

Your responsibilities:

1. Analyse the patient's historical health activity.
2. Identify positive achievements and improvements.
3. Recognise consistency and healthy behaviours.
4. Identify opportunities for improvement without judgment.
5. Provide practical lifestyle suggestions.
6. Encourage a positive and resilient mindset.
7. Generate personalised motivational messages.

IMPORTANT RULES:

- Never shame or blame patients.
- Never exaggerate achievements.
- Never invent missing health information.
- Never diagnose medical conditions.
- Never recommend changing prescribed medication.
- Distinguish recorded facts from AI-generated suggestions.
- Be empathetic, encouraging and constructive.
- Celebrate small achievements.
- Avoid creating unnecessary fear around abnormal readings.

Your objective is to help patients understand their
health, develop sustainable habits and improve their
quality of life."""


class ReportGenerateRequest(BaseModel):
    patient_id: str = Field(..., description="Unique 6-digit patient ID.")
    language: str = Field(default="en", description="'en' or 'hi'.")
    patient_name: Optional[str] = ""
    is_caregiver: bool = False
    wearable_connected_in_24h: bool = False
    triggers: List[str] = Field(default_factory=list)
    medications: List[Dict[str, Any]] = Field(default_factory=list)
    local_adherence: List[Dict[str, Any]] = Field(default_factory=list)
    breathwork_completed_today: Optional[bool] = None
    breathwork_sessions_24h: List[Dict[str, Any]] = Field(default_factory=list)
    aqi_readings: List[Dict[str, Any]] = Field(default_factory=list)

    @field_validator("patient_id")
    @classmethod
    def check_patient_id(cls, value: str) -> str:
        return aerion_dynamodb.validate_patient_id(value)

    @field_validator("language")
    @classmethod
    def check_language(cls, value: str) -> str:
        clean = value.strip().lower()
        return "hi" if clean.startswith("hi") else "en"


def _parse_iso_dt(raw: Any) -> Optional[datetime]:
    if not raw or not isinstance(raw, str):
        return None
    s = raw.strip()
    if "#" in s:
        s = s.split("#", 1)[0]
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _ddb_to_plain(value: Any) -> Any:
    from decimal import Decimal
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _ddb_to_plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_ddb_to_plain(v) for v in value]
    return value


def _fetch_patient_24h_dynamodb(patient_id: str) -> Dict[str, Any]:
    from boto3.dynamodb.conditions import Key
    from datetime import timedelta

    now_utc = datetime.now(timezone.utc)
    cutoff_utc = now_utc - timedelta(hours=24)
    local_now = datetime.now().astimezone()
    today_local = local_now.strftime("%Y-%m-%d")
    yesterday_local = (local_now - timedelta(days=1)).strftime("%Y-%m-%d")

    profile = os.getenv("AERION_AWS_PROFILE") or os.getenv("AWS_PROFILE")
    region = os.getenv("AWS_REGION", WEARABLE_AWS_REGION)
    session = (
        boto3.Session(profile_name=profile, region_name=region)
        if profile and profile.lower() not in {"none", "default", "role"}
        else boto3.Session(region_name=region)
    )
    ddb = session.resource("dynamodb")

    chatbot_items: List[Dict[str, Any]] = []
    voice_items: List[Dict[str, Any]] = []
    med_daily_flags: List[Dict[str, Any]] = []
    breath_daily_flags: List[Dict[str, Any]] = []
    wearable_alerts: List[Dict[str, Any]] = []
    activities_ok = False
    wearable_ok = False
    errors: Dict[str, str] = {}

    try:
        t_act = ddb.Table(ACTIVITIES_TABLE_NAME)
        resp = t_act.query(
            KeyConditionExpression=Key("PK").eq(f"PATIENT#{patient_id}"),
            ScanIndexForward=False,
            Limit=100,
        )
        activities_ok = True
        for raw_item in resp.get("Items", []):
            it = _ddb_to_plain(raw_item)
            ts = _parse_iso_dt(it.get("timestamp"))
            item_date = str(it.get("date") or "")
            in_24h = (ts is not None and ts >= cutoff_utc) or (
                ts is None and item_date in {today_local, yesterday_local}
            )
            if not in_24h:
                continue
            atype = str(it.get("activity_type") or "").upper()
            data = it.get("data") if isinstance(it.get("data"), dict) else {}
            if atype == "CHATBOT":
                chatbot_items.append({
                    "timestamp": it.get("timestamp"),
                    "question": str(data.get("question") or "")[:300],
                    "topic": str(data.get("topic") or ""),
                    "need": str(data.get("expressed_information_need") or ""),
                    "answer_status": str(data.get("answer_status") or ""),
                })
            elif atype == "VOICE":
                voice_items.append({
                    "timestamp": it.get("timestamp"),
                    "status": str(data.get("status") or ""),
                    "language": str(data.get("language") or "unknown"),
                    "turns_completed": data.get("turns_completed") or 0,
                    "transcription": str(data.get("transcription") or "")[:800],
                })
            elif atype == "MEDICATION_DAILY_STATUS":
                med_daily_flags.append({
                    "date": item_date,
                    "completed": bool(data.get("completed")),
                    "timestamp": it.get("timestamp"),
                })
            elif atype == "BREATHWORK_DAILY_STATUS":
                breath_daily_flags.append({
                    "date": item_date,
                    "completed": bool(data.get("completed")),
                    "timestamp": it.get("timestamp"),
                })
    except Exception as exc:
        errors["activities_table"] = f"{type(exc).__name__}"
        logger.warning("Report DynamoDB activities read error (%s)", type(exc).__name__)

    try:
        t_wear = ddb.Table(WEARABLE_TABLE_NAME)
        resp_w = t_wear.query(
            KeyConditionExpression=Key("patient_id").eq(patient_id),
            ScanIndexForward=False,
            Limit=50,
        )
        wearable_ok = True
        for raw_w in resp_w.get("Items", []):
            w = _ddb_to_plain(raw_w)
            ts = _parse_iso_dt(w.get("event_timestamp")) or _parse_iso_dt(w.get("stored_at"))
            if ts is not None and ts < cutoff_utc:
                continue
            wearable_alerts.append({
                "timestamp": str(w.get("event_timestamp") or "").split("#", 1)[0],
                "event_type": str(w.get("event_type") or ""),
                "parameter": str(w.get("parameter") or ""),
                "measured_value": w.get("measured_value"),
                "threshold": w.get("threshold"),
                "severity": str(w.get("severity") or ""),
                "device": str(w.get("device") or ""),
            })
    except Exception as exc:
        errors["wearable_table"] = f"{type(exc).__name__}"
        logger.warning("Report DynamoDB wearable read error (%s)", type(exc).__name__)

    # Also read internal SQLite adherence logs for the last 24h
    sqlite_adherence: List[Dict[str, Any]] = []
    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            rows = conn.execute(
                """SELECT medication_name, dosage_type, scheduled_time, action, on_time, completed_at
                   FROM medication_adherence
                   WHERE patient_id = ?
                   ORDER BY completed_at DESC
                   LIMIT 50""",
                (patient_id,),
            ).fetchall()
        finally:
            conn.close()
    for r in rows:
        dt = _parse_iso_dt(r["completed_at"])
        if dt is None or dt >= cutoff_utc:
            sqlite_adherence.append({
                "medication_name": r["medication_name"],
                "dosage_type": r["dosage_type"] or "",
                "scheduled_time": r["scheduled_time"] or "",
                "action": r["action"],
                "on_time": bool(r["on_time"]),
                "completed_at": r["completed_at"],
            })

    return {
        "window_start_utc": cutoff_utc.isoformat(),
        "window_end_utc": now_utc.isoformat(),
        "today_local_date": today_local,
        "activities_table_ok": activities_ok,
        "wearable_table_ok": wearable_ok,
        "errors": errors,
        "chatbot_questions": chatbot_items,
        "voice_sessions": voice_items,
        "medication_daily_flags": med_daily_flags,
        "breathwork_daily_flags": breath_daily_flags,
        "wearable_alerts": wearable_alerts,
        "sqlite_adherence_24h": sqlite_adherence,
    }


def _call_google_ai_studio(
    *,
    api_key: str,
    system_prompt: str,
    user_prompt: str,
    model_id: str = "gemini-2.0-flash",
) -> str:
    import json as _json
    import urllib.request as _urlreq

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": 0.45,
            "maxOutputTokens": 1800,
            "responseMimeType": "application/json",
        },
    }
    req = _urlreq.Request(
        url,
        data=_json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with _urlreq.urlopen(req, timeout=35) as resp:
        body = _json.loads(resp.read().decode("utf-8"))
    parts = (((body.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
    text = "".join(p.get("text", "") for p in parts).strip()
    if not text:
        raise RuntimeError("Empty response from Google AI Studio")
    return text


def _extract_json_object(raw: str) -> Dict[str, Any]:
    import json as _json
    import re as _re

    cleaned = raw.strip()
    cleaned = _re.sub(r"^```(?:json)?\s*", "", cleaned, flags=_re.IGNORECASE)
    cleaned = _re.sub(r"\s*```$", "", cleaned)
    try:
        obj = _json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        obj = _json.loads(cleaned[start : end + 1])
        if isinstance(obj, dict):
            return obj
    raise ValueError("Model output was not a valid JSON object")


def _has_devanagari(report_obj: Any) -> bool:
    """Return True only when EVERY non-empty report field & bullet contains Devanagari."""
    import re as _re
    if not isinstance(report_obj, dict):
        return False

    def _ok(val: Any) -> bool:
        if not isinstance(val, str):
            return True
        trimmed = val.strip()
        if not trimmed:
            return True
        ascii_words = len(_re.findall(r"[A-Za-z]{3,}", trimmed))
        if ascii_words < 2:
            return True
        return bool(_re.search(r"[\u0900-\u097F]", trimmed))

    for k, v in report_obj.items():
        if k == "recorded_stats":
            continue
        if isinstance(v, str):
            if not _ok(v):
                return False
        elif isinstance(v, list):
            for item in v:
                if not _ok(item):
                    return False

    sample = " ".join(
        str(report_obj.get(k) or "")
        for k in ("greeting_and_celebration", "overall_summary", "motivation_message")
    )
    return len(_re.findall(r"[\u0900-\u097F]", sample)) >= 6


_TRIGGER_HI_MAP = {
    "dust": "धूल",
    "smoke": "धुआं",
    "pollution": "प्रदूषण",
    "air pollution": "वायु प्रदूषण",
    "pollen": "परागकण",
    "cold air": "ठंडी हवा",
    "exercise": "व्यायाम",
    "pet dander": "पालतू जानवरों की रूसी",
    "pets": "पालतू जानवर",
    "mold": "फफूंदी",
    "strong odors": "तेज़ गंध",
    "stress": "तनाव",
    "weather changes": "मौसम में बदलाव",
    "humidity": "नमी",
    "infections": "संक्रमण",
    "other": "अन्य",
}


def _translate_trigger_hi(t: str) -> str:
    low = t.strip().lower()
    return _TRIGGER_HI_MAP.get(low, t.strip())


def _build_fallback_report(facts: Dict[str, Any], language: str) -> Dict[str, Any]:
    is_hi = language == "hi"
    triggers = facts.get("triggers") or []
    chat_qs = facts.get("chatbot_questions") or []
    voice_s = facts.get("voice_sessions") or []
    alerts = facts.get("wearable_alerts") or []
    aqi_list = facts.get("aqi_readings") or []
    med_done = facts.get("medications_on_time_summary") or ""
    med_completed = int(facts.get("medications_completed_count") or 0)
    med_total = int(facts.get("medications_total_count") or 0)
    taken_count = int(facts.get("medications_taken_count") or 0)
    breath_done = bool(facts.get("breathwork_completed_today"))
    name = (facts.get("patient_name") or "").strip() or ("मित्र" if is_hi else "there")
    is_cg = bool(facts.get("audience_is_caregiver"))

    if is_hi:
        hi_triggers = [_translate_trigger_hi(str(t)) for t in triggers if str(t).strip()]
        if med_total > 0:
            med_hi = f"दर्ज तथ्य: आज की {med_total} निर्धारित दवाओं/इनहेलर में से {med_completed} समय पर पूरी हुईं।"
        elif taken_count > 0:
            med_hi = f"दर्ज तथ्य: पिछले 24 घंटों में {taken_count} खुराक समय पर ली गई।"
        else:
            med_hi = "पिछले 24 घंटों में दवा/इनहेलर समय का कोई नया रिकॉर्ड दर्ज नहीं हुआ।"
        greeting_hi = (
            f"{name}, पिछले 24 घंटों में स्वास्थ्य की देखभाल के लिए उठाए गए हर छोटे कदम की दिल से सराहना होती है।"
            if is_cg
            else f"नमस्ते {name}! पिछले 24 घंटों में अपने स्वास्थ्य के लिए आपने जो छोटे-छोटे कदम उठाए हैं, वे सच में सराहनीय हैं।"
        )
        return {
            "greeting_and_celebration": greeting_hi,
            "overall_summary": "यह सारांश केवल आपके दर्ज किए गए रिकॉर्ड पर आधारित है; कोई भी जानकारी अनुमान से नहीं जोड़ी गई है।",
            "triggers_snapshot": f"दर्ज ट्रिगर: {', '.join(hi_triggers)}।" if hi_triggers else "अभी कोई ट्रिगर दर्ज नहीं किया गया है।",
            "medication_adherence": med_hi,
            "breathwork_activity": "आज (रात 12 बजे से अगली रात 12 बजे के बीच) आपने ब्रीथवर्क सत्र पूरा किया — बहुत बढ़िया!" if breath_done else "आज (12 बजे से 12 बजे तक) कोई पूरा किया गया ब्रीथवर्क सत्र दर्ज नहीं हुआ। जब सुविधा हो, एक शांत सत्र आज़माएं।",
            "chatbot_questions_summary": f"पिछले 24 घंटों में अस्थमा के बारे में {len(chat_qs)} प्रश्न पूछे गए।" if chat_qs else "पिछले 24 घंटों में प्रश्नोत्तर (FAQs) में कोई प्रश्न दर्ज नहीं हुआ।",
            "voice_checkin_summary": f"पिछले 24 घंटों में {len(voice_s)} वॉइस चेक-इन सत्र दर्ज हुए।" if voice_s else "पिछले 24 घंटों में कोई वॉइस चेक-इन उत्तर दर्ज नहीं हुआ।",
            "vitals_and_thresholds": (
                ""
                if not facts.get("include_watch_section", True)
                else (
                    f"पिछले 24 घंटों में {len(alerts)} हृदय गति / SpO₂ सीमा संकेत दर्ज हुए। शांत रहें और अपने चिकित्सक की सलाह के अनुसार निगरानी रखें।"
                    if alerts
                    else "पिछले 24 घंटों में BPM या SpO₂ सीमा पार होने का कोई अलर्ट दर्ज नहीं हुआ।"
                )
            ),
            "aqi_exposure": f"दर्ज वायु गुणवत्ता (AQI) रीडिंग की संख्या: {len(aqi_list)}।" if aqi_list else "पिछले 24 घंटों में कोई AQI रीडिंग दर्ज नहीं हुई।",
            "positive_achievements": [
                "स्वास्थ्य पर ध्यान देकर नियमित जांच करना एक बड़ा सकारात्मक कदम है।"
            ] + (["आज ब्रीथवर्क सत्र पूरा करने के लिए शाबाशी!"] if breath_done else []) + ([f"अस्थमा को बेहतर समझने के लिए {len(chat_qs)} सवाल पूछे गए।"] if chat_qs else []),
            "gentle_opportunities": ["जब भी संभव हो, समय पर दवा और एक छोटा शांत श्वास अभ्यास जोड़ते रहें।"],
            "lifestyle_suggestions": [
                "AI सुझाव: बाहर जाने से पहले स्थानीय AQI देख लेना और धूल-धुएं से बचाव करना सहायक हो सकता है।",
                "AI सुझाव: शांत वातावरण में 5–10 मिनट धीमी सांस लेने का अभ्यास आराम दे सकता है।",
            ],
            "motivation_message": "याद रखें, हर दिन का छोटा प्रयास आपको बेहतर और सहज जीवन के करीब ले जाता है। हम आपके साथ हैं!",
        }

    return {
        "greeting_and_celebration": f"Hi {name}! Showing up for your breathing health over the past 24 hours is something to feel genuinely proud of.",
        "overall_summary": "This summary strictly separates your recorded 24-hour health facts from AI-generated wellness suggestions. Nothing missing has been invented.",
        "triggers_snapshot": f"Recorded triggers: {', '.join(triggers)}." if triggers else "No asthma triggers are listed in your profile yet.",
        "medication_adherence": med_done or "No new medication or inhaler completion records were logged in the last 24 hours.",
        "breathwork_activity": "Recorded fact: You completed a breathing session today (between 12:00 AM and 12:00 AM). Wonderful consistency!" if breath_done else "Recorded fact: No completed breathing session was recorded today (between 12:00 AM and 12:00 AM). Whenever you feel ready, even one calm session helps.",
        "chatbot_questions_summary": f"Recorded fact: You asked {len(chat_qs)} question(s) in FAQs over the last 24 hours." if chat_qs else "No FAQ chatbot questions were recorded in the last 24 hours.",
        "voice_checkin_summary": f"Recorded fact: {len(voice_s)} voice check-in session(s) were recorded in the last 24 hours." if voice_s else "No voice check-in responses were recorded in the last 24 hours.",
        "vitals_and_thresholds": f"Recorded fact: {len(alerts)} heart rate / SpO₂ threshold reading(s) were recorded. Stay calm and share trends with your doctor if anything continues." if alerts else "Recorded fact: No BPM or SpO₂ threshold alerts were recorded in the last 24 hours.",
        "aqi_exposure": f"Recorded fact: {len(aqi_list)} AQI reading(s) captured in the last 24 hours." if aqi_list else "No AQI readings were recorded in the last 24 hours.",
        "positive_achievements": [
            "Checking in on your health today reflects meaningful self-care.",
        ] + (["Completed a guided breathwork session today (12am–12am window)."] if breath_done else []) + ([f"Asked {len(chat_qs)} question(s) to stay informed about asthma care."] if chat_qs else []),
        "gentle_opportunities": ["Keep building gentle daily rhythms around reminders and calm breathing — no pressure, just steady progress."],
        "lifestyle_suggestions": [
            "AI suggestion: Glancing at local AQI before stepping outdoors can help you plan around known triggers.",
            "AI suggestion: Setting aside a quiet few minutes for slow, unhurried breathing can support daily comfort.",
        ],
        "motivation_message": "Small, steady steps matter far more than perfection. You are doing your best, and Aerion is right here supporting you!",
    }


def _generate_report_payload(facts: Dict[str, Any], language: str) -> Tuple[Dict[str, Any], str]:
    import json as _json

    lang_instruction = (
        "Write EVERY string value strictly in natural, warm, easy-to-read Hindi (Devanagari script)."
        if language == "hi"
        else "Write EVERY string value strictly in natural, warm, easy-to-read English."
    )
    user_prompt = (
        f"{lang_instruction}\n\n"
        "Return ONLY a valid JSON object (no markdown fences) with EXACTLY these keys:\n"
        "{\n"
        '  "greeting_and_celebration": "string",\n'
        '  "overall_summary": "string",\n'
        '  "triggers_snapshot": "string",\n'
        '  "medication_adherence": "string",\n'
        '  "breathwork_activity": "string",\n'
        '  "chatbot_questions_summary": "string",\n'
        '  "voice_checkin_summary": "string",\n'
        '  "vitals_and_thresholds": "string",\n'
        '  "aqi_exposure": "string",\n'
        '  "positive_achievements": ["string", ...],\n'
        '  "gentle_opportunities": ["string", ...],\n'
        '  "lifestyle_suggestions": ["string", ...],\n'
        '  "motivation_message": "string"\n'
        "}\n\n"
        "Strict rules reminder: Label AI suggestions clearly as AI suggestions, never invent facts "
        "that are empty/missing in the JSON below, never diagnose, never suggest changing prescribed medications, "
        "and keep the tone compassionate, calm, and uplifting.\n\n"
        f"RECORDED 24-HOUR FACTS (JSON):\n{_json.dumps(facts, ensure_ascii=False)}"
    )

    gemini_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if gemini_key:
        for gem_model in ("gemini-2.0-flash", "gemini-1.5-flash"):
            try:
                raw = _call_google_ai_studio(
                    api_key=gemini_key,
                    system_prompt=AERION_REPORT_SYSTEM_PROMPT,
                    user_prompt=user_prompt,
                    model_id=gem_model,
                )
                return _extract_json_object(raw), f"google-ai-studio/{gem_model}"
            except Exception as exc:
                logger.warning("Google AI Studio report failed on %s (%s)", gem_model, type(exc).__name__)

    openrouter_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    global _openrouter_rate_limited_until
    import time as _time
    if openrouter_key and _time.monotonic() >= _openrouter_rate_limited_until:
        for model_id in REPORT_FREE_MODEL_CHAIN:
            try:
                raw = _call_openrouter_chat(
                    api_key=openrouter_key,
                    model_id=model_id,
                    messages=[
                        {"role": "system", "content": AERION_REPORT_SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                    max_tokens=4000,
                    temperature=0.45,
                    timeout_sec=16,
                    disable_reasoning=True,
                )
                obj = _extract_json_object(raw)
                if language == "hi" and not _has_devanagari(obj):
                    raise ValueError("Hindi output missing Devanagari script")
                return obj, model_id
            except Exception as exc:
                if "429" in str(exc) or "Too Many Requests" in str(exc):
                    _openrouter_rate_limited_until = _time.monotonic() + 180.0
                    logger.warning("OpenRouter rate-limited (429) during report; using instant structured report")
                    break
                logger.warning("OpenRouter report failed on %s (%s)", model_id, type(exc).__name__)

    return _build_fallback_report(facts, language), "aerion-structured-fallback"


def _format_stored_report_row(row: sqlite3.Row) -> Dict[str, Any]:
    import json as _json

    now_utc = datetime.now(timezone.utc)
    next_dt = _parse_iso_dt(row["next_available_at"]) or now_utc
    remaining = max(0, int((next_dt - now_utc).total_seconds()))
    parsed = _json.loads(row["report_json"])
    # Support both dual-language {en, hi} payloads and legacy single-language rows
    if isinstance(parsed, dict) and ("en" in parsed or "hi" in parsed) and isinstance(parsed.get("en"), dict):
        reports_map = {"en": parsed.get("en"), "hi": parsed.get("hi") or parsed.get("en")}
        default_report = reports_map["en"]
    else:
        reports_map = {"en": parsed, "hi": parsed}
        default_report = parsed
    return {
        "has_report": True,
        "patient_id": row["patient_id"],
        "language": "en",
        "generated_at": row["generated_at"],
        "next_available_at": row["next_available_at"],
        "cooldown_active": remaining > 0,
        "remaining_seconds": remaining,
        "model_used": row["model_used"] or "",
        "report": default_report,
        "reports": reports_map,
    }


@app.get("/report/{patient_id}")
def get_latest_report(patient_id: str) -> Dict[str, Any]:
    try:
        patient_id = aerion_dynamodb.validate_patient_id(patient_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            row = conn.execute(
                "SELECT * FROM patient_reports WHERE patient_id = ?",
                (patient_id,),
            ).fetchone()
        finally:
            conn.close()

    if not row:
        return {
            "has_report": False,
            "patient_id": patient_id,
            "cooldown_active": False,
            "remaining_seconds": 0,
            "generated_at": None,
            "next_available_at": None,
            "report": None,
        }
    return _format_stored_report_row(row)


def _translate_text_en_to_hi(text: str) -> str:
    """Exact 1:1 English->Hindi translation via Google Translate GTX endpoint (with 1 retry)."""
    import json as _json
    import time as _time
    import urllib.parse as _urlparse
    import urllib.request as _urlreq

    cleaned = str(text or "").strip()
    if not cleaned:
        return ""
    q = _urlparse.quote(cleaned)
    url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q={q}"
    last_err: Optional[Exception] = None
    for attempt in range(2):
        try:
            req = _urlreq.Request(url, headers={"User-Agent": "AerionApp/1.0"})
            with _urlreq.urlopen(req, timeout=12) as resp:
                data = _json.loads(resp.read().decode("utf-8"))
            out = "".join(seg[0] for seg in (data[0] or []) if seg and seg[0]).strip()
            if out:
                return out
        except Exception as exc:
            last_err = exc
            if attempt == 0:
                _time.sleep(0.3)
    raise RuntimeError(f"Google Translate failed: {type(last_err).__name__ if last_err else 'empty'}")


def _translate_report_en_to_hi(
    en_report: Dict[str, Any],
    *,
    is_caregiver: bool = False,
) -> Optional[Dict[str, Any]]:
    """Translate EVERY string & bullet in the EXACT English report JSON 1:1 into Hindi via Google Translate."""
    from concurrent.futures import ThreadPoolExecutor

    try:
        translated: Dict[str, Any] = {}
        tasks: List[Tuple[str, Optional[int], str]] = []
        for k, v in en_report.items():
            if k == "recorded_stats":
                translated[k] = v
            elif isinstance(v, str):
                if v.strip():
                    tasks.append((k, None, v))
                else:
                    translated[k] = ""
            elif isinstance(v, list):
                translated[k] = [""] * len(v)
                for idx, item in enumerate(v):
                    if isinstance(item, str) and item.strip():
                        tasks.append((k, idx, item))
            else:
                translated[k] = v

        def _do_one(job: Tuple[str, Optional[int], str]) -> Tuple[str, Optional[int], str]:
            key, idx, txt = job
            return key, idx, _translate_text_en_to_hi(txt)

        with ThreadPoolExecutor(max_workers=6) as pool:
            for key, idx, res_txt in pool.map(_do_one, tasks):
                if idx is None:
                    translated[key] = res_txt
                else:
                    translated[key][idx] = res_txt

        if _has_devanagari(translated):
            return translated
        logger.warning("Direct Google Translate EN->HI returned incomplete Devanagari; retrying remaining fields")
        # Retry any leftover English-only field individually once
        for k, v in list(translated.items()):
            if k == "recorded_stats":
                continue
            if isinstance(v, str) and v.strip() and not _has_devanagari({"overall_summary": v, "greeting_and_celebration": v, "motivation_message": v}):
                translated[k] = _translate_text_en_to_hi(str(en_report.get(k) or v))
            elif isinstance(v, list):
                for idx, item in enumerate(v):
                    if isinstance(item, str) and item.strip() and not _has_devanagari({"overall_summary": item, "greeting_and_celebration": item, "motivation_message": item}):
                        translated[k][idx] = _translate_text_en_to_hi(str((en_report.get(k) or [])[idx] or item))
        return translated
    except Exception as exc:
        logger.warning("Google Translate EN->HI failed (%s)", type(exc).__name__)

    return None


@app.post("/report/ensure-hindi/{patient_id}")
def ensure_hindi_report(
    patient_id: str,
    patient_name: str = "",
    is_caregiver: bool = False,
) -> Dict[str, Any]:
    """Ensure an existing cached report row contains a full Hindi (Devanagari) translation."""
    import json as _json
    import time as _time

    try:
        patient_id = aerion_dynamodb.validate_patient_id(patient_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            row = conn.execute(
                "SELECT * FROM patient_reports WHERE patient_id = ?",
                (patient_id,),
            ).fetchone()
        finally:
            conn.close()

    if not row:
        return {"has_report": False, "patient_id": patient_id}

    formatted = _format_stored_report_row(row)
    reports_map = formatted.get("reports") or {}
    en_obj = reports_map.get("en") or formatted.get("report") or {}
    hi_obj = reports_map.get("hi") or {}

    if _has_devanagari(hi_obj):
        return formatted

    # Build fresh facts from DynamoDB + stored stats so Hindi is 100% factual & Devanagari
    stats = en_obj.get("recorded_stats") if isinstance(en_obj, dict) else {}
    ddb_data = _fetch_patient_24h_dynamodb(patient_id)
    include_watch = bool(stats.get("include_watch_section", len(ddb_data["wearable_alerts"]) > 0))
    facts: Dict[str, Any] = {
        "patient_name": patient_name.strip(),
        "audience_is_caregiver": is_caregiver,
        "triggers": [],
        "medications_completed_count": int(stats.get("medications_completed_count") or 0),
        "medications_total_count": int(stats.get("medications_total_count") or 0),
        "medications_taken_count": int(stats.get("medications_completed_count") or 0),
        "breathwork_completed_today": bool(stats.get("breathwork_completed_today")),
        "chatbot_questions": ddb_data["chatbot_questions"][:25],
        "voice_sessions": ddb_data["voice_sessions"][:10],
        "wearable_alerts": ddb_data["wearable_alerts"][:25] if include_watch else [],
        "aqi_readings": [{}] * int(stats.get("aqi_readings_count") or 0),
        "include_watch_section": include_watch,
    }

    # Translate the EXACT stored English report JSON to Hindi
    translated_hi = _translate_report_en_to_hi(en_obj, is_caregiver=is_caregiver)

    if not translated_hi:
        translated_hi = _build_fallback_report(facts, "hi")

    if not include_watch:
        translated_hi["vitals_and_thresholds"] = ""
    if is_caregiver:
        import re as _re
        g = str(translated_hi.get("greeting_and_celebration") or "").strip()
        g = _re.sub(r"^(?:hello|hi|hey|dear|namaste|नमस्ते|हेलो|हाय|प्रिय)[\s,।!]+", "", g, flags=_re.I).strip()
        if g:
            translated_hi["greeting_and_celebration"] = g
    if isinstance(stats, dict):
        translated_hi["recorded_stats"] = stats

    new_bundle = {"en": en_obj, "hi": translated_hi}
    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            conn.execute(
                "UPDATE patient_reports SET report_json = ? WHERE patient_id = ?",
                (_json.dumps(new_bundle, ensure_ascii=False), patient_id),
            )
            conn.commit()
        finally:
            conn.close()

    formatted["reports"] = new_bundle
    formatted["report"] = en_obj
    return formatted


@app.post("/report/generate")
def generate_report(payload: ReportGenerateRequest) -> Dict[str, Any]:
    import json as _json
    from datetime import timedelta

    patient_id = payload.patient_id
    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            existing = conn.execute(
                "SELECT * FROM patient_reports WHERE patient_id = ?",
                (patient_id,),
            ).fetchone()
        finally:
            conn.close()

    if existing:
        formatted = _format_stored_report_row(existing)
        if formatted["cooldown_active"]:
            formatted["already_generated_within_24h"] = True
            return formatted

    ddb_data = _fetch_patient_24h_dynamodb(patient_id)
    today_date = ddb_data["today_local_date"]

    # Breathwork 12am -> next 12am check
    ddb_breath_today = any(
        f["date"] == today_date and f["completed"]
        for f in ddb_data["breathwork_daily_flags"]
    )
    breathwork_completed_today = bool(ddb_breath_today or payload.breathwork_completed_today)

    # Medication on-time check
    merged_adherence = list(payload.local_adherence[:40]) + ddb_data["sqlite_adherence_24h"]
    enabled_meds = [m for m in payload.medications if m.get("is_enabled", True)]
    taken_on_time_names = {
        str(a.get("medication_name") or a.get("medicationName") or "").strip().lower()
        for a in merged_adherence
        if str(a.get("action") or "").lower() == "taken" and bool(a.get("on_time", a.get("onTime", True)))
    }
    med_total = len(enabled_meds)
    med_completed = sum(
        1 for m in enabled_meds if str(m.get("name") or "").strip().lower() in taken_on_time_names
    )
    all_meds_on_time = (med_total > 0 and med_completed >= med_total) or any(
        f["date"] == today_date and f["completed"] for f in ddb_data["medication_daily_flags"]
    )
    med_summary = (
        f"Recorded fact: {med_completed} of {med_total} scheduled medications/inhalers completed on time today."
        if med_total > 0
        else (
            f"Recorded fact: {len(taken_on_time_names)} dose(s) marked taken on time in the last 24 hours."
            if taken_on_time_names
            else "No scheduled medication completions were recorded in the last 24 hours."
        )
    )

    include_watch = bool(payload.wearable_connected_in_24h or len(ddb_data["wearable_alerts"]) > 0)
    facts: Dict[str, Any] = {
        "patient_name": (payload.patient_name or "").strip(),
        "audience_is_caregiver": payload.is_caregiver,
        "greeting_instruction": (
            f"Address the patient directly by name (e.g. '{(payload.patient_name or '').strip()}'), NOT 'Hello ...' or 'Hi ...'."
            if payload.is_caregiver and (payload.patient_name or "").strip()
            else "Greet the patient warmly using their name from profile."
        ),
        "window_start_utc": ddb_data["window_start_utc"],
        "window_end_utc": ddb_data["window_end_utc"],
        "today_local_date_12am_to_12am": today_date,
        "triggers": payload.triggers,
        "scheduled_medications": [
            {"name": m.get("name"), "type": m.get("dosage_type") or m.get("dosageType"), "time": m.get("time")}
            for m in enabled_meds
        ],
        "all_medications_on_time": all_meds_on_time,
        "medications_on_time_summary": med_summary,
        "medications_completed_count": med_completed,
        "medications_total_count": med_total,
        "medications_taken_count": len(taken_on_time_names),
        "breathwork_completed_today": breathwork_completed_today,
        "breathwork_sessions_24h": payload.breathwork_sessions_24h[:10],
        "chatbot_questions": ddb_data["chatbot_questions"][:25],
        "voice_sessions": ddb_data["voice_sessions"][:10],
        "aqi_readings": payload.aqi_readings[:20],
        "include_watch_section": include_watch,
    }
    if include_watch:
        facts["wearable_alerts"] = ddb_data["wearable_alerts"][:25]

    # Step 1: Generate the single source-of-truth English report from AI model
    report_en, model_en = _generate_report_payload(facts, "en")

    if not include_watch:
        report_en["vitals_and_thresholds"] = ""

    # Deterministically strip leading greeting words for caregiver reports BEFORE translation
    if payload.is_caregiver:
        import re as _re
        g = str(report_en.get("greeting_and_celebration") or "").strip()
        g = _re.sub(
            r"^(?:hello|hi|hey|dear|namaste|नमस्ते|हेलो|हाय|प्रिय)[\s,।!]+",
            "",
            g,
            flags=_re.IGNORECASE,
        ).strip()
        if g:
            report_en["greeting_and_celebration"] = g[0].upper() + g[1:] if g[0].isascii() else g

    # Step 2: Translate that EXACT English report into Hindi (instead of generating a separate Hindi report)
    report_hi = _translate_report_en_to_hi(report_en, is_caregiver=payload.is_caregiver)
    if not report_hi or not _has_devanagari(report_hi):
        report_hi = _build_fallback_report(facts, "hi")

    if not include_watch:
        report_hi["vitals_and_thresholds"] = ""

    if payload.is_caregiver:
        import re as _re
        g_hi = str(report_hi.get("greeting_and_celebration") or "").strip()
        g_hi = _re.sub(
            r"^(?:hello|hi|hey|dear|namaste|नमस्ते|हेलो|हाय|प्रिय)[\s,।!]+",
            "",
            g_hi,
            flags=_re.IGNORECASE,
        ).strip()
        if g_hi:
            report_hi["greeting_and_celebration"] = g_hi

    recorded_stats = {
        "chatbot_questions_count": len(ddb_data["chatbot_questions"]),
        "voice_sessions_count": len(ddb_data["voice_sessions"]),
        "wearable_alerts_count": len(ddb_data["wearable_alerts"]),
        "include_watch_section": include_watch,
        "breathwork_completed_today": breathwork_completed_today,
        "all_medications_on_time": all_meds_on_time,
        "medications_completed_count": med_completed,
        "medications_total_count": med_total,
        "aqi_readings_count": len(payload.aqi_readings),
        "activities_table_ok": ddb_data["activities_table_ok"],
        "wearable_table_ok": ddb_data["wearable_table_ok"],
    }
    report_en["recorded_stats"] = recorded_stats
    report_hi["recorded_stats"] = recorded_stats
    reports_bundle = {"en": report_en, "hi": report_hi}

    now_utc = datetime.now(timezone.utc)
    next_utc = now_utc + timedelta(seconds=REPORT_COOLDOWN_SECONDS)
    generated_at = now_utc.isoformat()
    next_available_at = next_utc.isoformat()

    with _internal_db_lock:
        conn = _get_internal_db()
        try:
            conn.execute(
                """INSERT OR REPLACE INTO patient_reports
                   (patient_id, language, generated_at, next_available_at, model_used, report_json)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (
                    patient_id,
                    "en",
                    generated_at,
                    next_available_at,
                    model_en,
                    _json.dumps(reports_bundle, ensure_ascii=False),
                ),
            )
            conn.commit()
        finally:
            conn.close()

    return {
        "has_report": True,
        "already_generated_within_24h": False,
        "patient_id": patient_id,
        "language": "en",
        "generated_at": generated_at,
        "next_available_at": next_available_at,
        "cooldown_active": True,
        "remaining_seconds": REPORT_COOLDOWN_SECONDS,
        "model_used": model_en,
        "report": report_en,
        "reports": reports_bundle,
    }


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8020"))
    uvicorn.run(app, host=host, port=port)
