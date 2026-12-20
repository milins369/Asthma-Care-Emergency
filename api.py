"""FastAPI backend for Aerion's Strands-based asthma FAQ assistant.

Local development only: this initial API has no user authentication or rate
limiting. Do not expose it to the public internet until those controls are added.

Configuration is read from environment variables:
    OPENROUTER_API_KEY  Required for /chat.
    ASTHMA_SOURCE       "s3" (default) or "local".
    ASTHMA_S3_BUCKET    Defaults to the project's asthma S3 bucket.
    ASTHMA_S3_KEY       Defaults to "hello (1).md".
    AWS_REGION          Defaults to ap-southeast-2.
    AWS_PROFILE         Defaults to asthma-agent-dev; set to "none" when using
                        the normal AWS credential chain or an attached IAM role.
    ASTHMA_FAQ_MD       Local Markdown path when ASTHMA_SOURCE=local.
    ASTHMA_CORS_ORIGINS Comma-separated browser origins allowed by CORS.
"""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from chatbot3 import (
    DEFAULT_AWS_PROFILE,
    DEFAULT_AWS_REGION,
    DEFAULT_MD_PATH,
    DEFAULT_S3_BUCKET,
    DEFAULT_S3_KEY,
    MODEL_ID,
    AsthmaFAQAgent,
    MarkdownRAG,
    load_s3_markdown,
)


logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("aerion.api")


class ChatRequest(BaseModel):
    """One user question sent by the mobile or web client."""

    question: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="An asthma FAQ question for Aerion.",
    )

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("question must not be blank")
        return value


class ChatResponse(BaseModel):
    answer: str
    agent: Literal["Strands"] = "Strands"
    model: str = MODEL_ID
    knowledge_tool_calls: int


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    agent: Literal["Strands"] = "Strands"
    model: str = MODEL_ID
    knowledge_base: str


def _load_knowledge_base() -> tuple[MarkdownRAG, str]:
    """Load the configured knowledge base once when the API process starts."""
    source = os.getenv("ASTHMA_SOURCE", "s3").strip().lower()

    if source == "s3":
        bucket = os.getenv("ASTHMA_S3_BUCKET", DEFAULT_S3_BUCKET).strip()
        key = os.getenv("ASTHMA_S3_KEY", DEFAULT_S3_KEY).strip()
        region = os.getenv("AWS_REGION", DEFAULT_AWS_REGION).strip()
        profile = os.getenv("AWS_PROFILE", DEFAULT_AWS_PROFILE).strip()

        markdown, label = load_s3_markdown(
            bucket=bucket,
            key=key,
            region=region,
            profile=profile or None,
        )
        return MarkdownRAG(md_text=markdown, source_label=label), label

    if source == "local":
        md_path = Path(os.getenv("ASTHMA_FAQ_MD", str(DEFAULT_MD_PATH))).expanduser()
        rag = MarkdownRAG(md_path=md_path)
        return rag, str(md_path.resolve())

    raise ValueError('ASTHMA_SOURCE must be either "s3" or "local".')


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Initialize the read-only RAG index once per API process."""
    rag, source_label = _load_knowledge_base()
    app.state.rag = rag
    app.state.knowledge_base = source_label
    logger.info("Aerion knowledge base loaded: %s (%d chunks)", source_label, len(rag.chunks))
    yield


app = FastAPI(
    title="Aerion Asthma FAQ API",
    description=(
        "Local development API for the Strands-powered asthma FAQ assistant. "
        "Answers are grounded in the configured Markdown knowledge base."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "ASTHMA_CORS_ORIGINS",
        "http://localhost:8081,http://127.0.0.1:8081,http://localhost:19006",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.get("/", tags=["status"])
def root() -> dict[str, str]:
    return {
        "service": "Aerion Asthma FAQ API",
        "status": "online",
        "docs": "/docs",
    }


@app.get("/health", response_model=HealthResponse, tags=["status"])
def health(request: Request) -> HealthResponse:
    return HealthResponse(knowledge_base=request.app.state.knowledge_base)


@app.post("/chat", response_model=ChatResponse, tags=["chat"])
def chat(payload: ChatRequest, request: Request) -> ChatResponse:
    """Run one question through Strands and the approved RAG retrieval tool."""
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="OPENROUTER_API_KEY is not configured in the backend environment.",
        )

    try:
        # Build a fresh agent per request so its mutable tool-call counter is
        # not shared between concurrent requests. The RAG index is read-only
        # and is safely reused from application state.
        agent = AsthmaFAQAgent(rag=request.app.state.rag, api_key=api_key)
        answer = agent.answer(payload.question, debug_rag=False)
        tool_calls = agent.tool_call_count
    except Exception as exc:
        # Avoid returning provider details, credentials, or internal paths to
        # the mobile client. The exception class is sufficient for local logs.
        logger.error("Agent request failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="The AI service could not complete the request. Check backend logs.",
        ) from exc

    return ChatResponse(
        answer=answer,
        knowledge_tool_calls=tool_calls,
    )
