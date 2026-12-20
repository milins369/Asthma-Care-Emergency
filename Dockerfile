FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg libsndfile1 libportaudio2 libgomp1 ca-certificates curl && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.aerion.txt .
RUN pip install --no-cache-dir -r requirements.aerion.txt

COPY aerion_ai_api.py aerion_dynamodb.py chatbot3_with_question_analytics_dynamodb.py voicebot_dynamodb.py ./

RUN mkdir -p /app/data /app/models

ENV ASTHMA_SOURCE=s3 \
    AERION_PRELOAD_VOICE=1 \
    WEARABLE_AWS_REGION=ap-southeast-2 \
    AERION_INTERNAL_DB=/app/data/aerion_internal.db \
    PORT=8020 \
    PYTHONUNBUFFERED=1

EXPOSE 8020

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8020/health || exit 1

CMD ["sh", "-c", "uvicorn aerion_ai_api:app --host 0.0.0.0 --port ${PORT:-8020}"]
