"""
Wearable vitals backend
-----------------------
Continuously polls a wearable provider (BPM, SpO2, stress...) in the
background, stores readings in SQLite, and exposes them to your
React Native app via REST + WebSocket.

Install:
    pip install fastapi "uvicorn[standard]" httpx

Run (mock data, no wearable needed):
    uvicorn wearable_backend:app --host 0.0.0.0 --port 8000

Run with Fitbit:
    export WEARABLE_PROVIDER=fitbit
    export FITBIT_CLIENT_ID=...
    export FITBIT_CLIENT_SECRET=...
    export FITBIT_ACCESS_TOKEN=...
    export FITBIT_REFRESH_TOKEN=...
    uvicorn wearable_backend:app --host 0.0.0.0 --port 8000

Endpoints:
    GET  /latest              -> newest reading
    GET  /history?minutes=60  -> readings from the last N minutes
    WS   /ws                  -> live stream, one JSON reading per poll
"""

import asyncio
import base64
import os
import random
import sqlite3
import time
from abc import ABC, abstractmethod
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass
from typing import Optional

import httpx
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

POLL_INTERVAL_SECONDS = int(os.getenv("POLL_INTERVAL_SECONDS", "10"))
DB_PATH = os.getenv("DB_PATH", "vitals.db")


# --------------------------------------------------------------------------
# Data model
# --------------------------------------------------------------------------
@dataclass
class Reading:
    timestamp: float               # unix seconds
    bpm: Optional[float] = None
    spo2: Optional[float] = None   # percent
    stress: Optional[float] = None # 0-100 (often an estimate, see providers)
    hrv: Optional[float] = None    # ms (RMSSD)
    source: str = "unknown"


# --------------------------------------------------------------------------
# Providers: one class per wearable. Add new ones by subclassing.
# --------------------------------------------------------------------------
class WearableProvider(ABC):
    @abstractmethod
    async def fetch(self) -> Reading:
        ...


class MockProvider(WearableProvider):
    """Fake data so you can build/test the app before a device is connected."""

    async def fetch(self) -> Reading:
        return Reading(
            timestamp=time.time(),
            bpm=round(random.gauss(75, 6), 1),
            spo2=round(random.uniform(95, 99), 1),
            stress=round(random.uniform(10, 60), 1),
            hrv=round(random.uniform(30, 70), 1),
            source="mock",
        )


class FitbitProvider(WearableProvider):
    """
    Fitbit Web API. Notes:
    - Intraday heart rate needs Fitbit's approval for personal/other apps.
    - Fitbit has no public stress endpoint, so stress here is a rough
      estimate derived from HRV (lower HRV -> higher stress). Treat it as
      a proxy, not a medical value.
    """

    BASE = "https://api.fitbit.com"

    def __init__(self):
        self.client_id = os.environ["FITBIT_CLIENT_ID"]
        self.client_secret = os.environ["FITBIT_CLIENT_SECRET"]
        self.access_token = os.environ["FITBIT_ACCESS_TOKEN"]
        self.refresh_token = os.environ["FITBIT_REFRESH_TOKEN"]
        self.http = httpx.AsyncClient(timeout=15)

    async def _refresh(self):
        basic = base64.b64encode(
            f"{self.client_id}:{self.client_secret}".encode()
        ).decode()
        r = await self.http.post(
            f"{self.BASE}/oauth2/token",
            headers={"Authorization": f"Basic {basic}"},
            data={"grant_type": "refresh_token", "refresh_token": self.refresh_token},
        )
        r.raise_for_status()
        tokens = r.json()
        self.access_token = tokens["access_token"]
        self.refresh_token = tokens["refresh_token"]  # Fitbit rotates this; persist it in production

    async def _get(self, path: str) -> dict:
        for attempt in range(2):
            r = await self.http.get(
                f"{self.BASE}{path}",
                headers={"Authorization": f"Bearer {self.access_token}"},
            )
            if r.status_code == 401 and attempt == 0:
                await self._refresh()
                continue
            r.raise_for_status()
            return r.json()
        return {}

    async def fetch(self) -> Reading:
        reading = Reading(timestamp=time.time(), source="fitbit")

        try:
            hr = await self._get("/1/user/-/activities/heart/date/today/1d/1min.json")
            dataset = hr.get("activities-heart-intraday", {}).get("dataset", [])
            if dataset:
                reading.bpm = dataset[-1]["value"]
        except httpx.HTTPError:
            pass

        try:
            sp = await self._get("/1/user/-/spo2/date/today.json")
            reading.spo2 = (sp.get("value") or {}).get("avg")
        except httpx.HTTPError:
            pass

        try:
            hv = await self._get("/1/user/-/hrv/date/today.json")
            rows = hv.get("hrv", [])
            if rows:
                rmssd = rows[-1]["value"]["dailyRmssd"]
                reading.hrv = rmssd
                # crude proxy: ~20ms -> very stressed, ~80ms -> relaxed
                reading.stress = round(max(0, min(100, 100 - (rmssd - 20) * (100 / 60))), 1)
        except httpx.HTTPError:
            pass

        return reading


def build_provider() -> WearableProvider:
    name = os.getenv("WEARABLE_PROVIDER", "mock").lower()
    if name == "fitbit":
        return FitbitProvider()
    return MockProvider()


# --------------------------------------------------------------------------
# Storage
# --------------------------------------------------------------------------
def db_connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.execute(
        """CREATE TABLE IF NOT EXISTS readings (
            timestamp REAL PRIMARY KEY, bpm REAL, spo2 REAL,
            stress REAL, hrv REAL, source TEXT)"""
    )
    conn.row_factory = sqlite3.Row
    return conn


def save(conn: sqlite3.Connection, r: Reading):
    conn.execute(
        "INSERT OR REPLACE INTO readings VALUES (?,?,?,?,?,?)",
        (r.timestamp, r.bpm, r.spo2, r.stress, r.hrv, r.source),
    )
    conn.commit()


# --------------------------------------------------------------------------
# Live broadcast to connected app clients
# --------------------------------------------------------------------------
class Hub:
    def __init__(self):
        self.clients: set[WebSocket] = set()

    async def broadcast(self, payload: dict):
        dead = []
        for ws in self.clients:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)


hub = Hub()
conn = db_connect()
provider = build_provider()


# --------------------------------------------------------------------------
# Background polling loop
# --------------------------------------------------------------------------
async def poll_forever():
    backoff = POLL_INTERVAL_SECONDS
    while True:
        try:
            reading = await provider.fetch()
            save(conn, reading)
            await hub.broadcast(asdict(reading))
            backoff = POLL_INTERVAL_SECONDS  # reset after success
        except Exception as e:
            print(f"[poller] fetch failed: {e}")
            backoff = min(backoff * 2, 300)  # back off up to 5 min
        await asyncio.sleep(backoff)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(poll_forever())
    yield
    task.cancel()


app = FastAPI(title="Wearable Vitals Backend", lifespan=lifespan)


# --------------------------------------------------------------------------
# API for the React Native app
# --------------------------------------------------------------------------
@app.get("/latest")
def latest():
    row = conn.execute(
        "SELECT * FROM readings ORDER BY timestamp DESC LIMIT 1"
    ).fetchone()
    return dict(row) if row else {}


@app.get("/history")
def history(minutes: int = 60):
    since = time.time() - minutes * 60
    rows = conn.execute(
        "SELECT * FROM readings WHERE timestamp >= ? ORDER BY timestamp", (since,)
    ).fetchall()
    return [dict(r) for r in rows]


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    hub.clients.add(ws)
    try:
        while True:
            await ws.receive_text()  # keep connection open
    except WebSocketDisconnect:
        hub.clients.discard(ws)