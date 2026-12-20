from pydantic import BaseModel, Field
from typing import Optional


class WearableReading(BaseModel):

    patient_id: str = Field(
        pattern=r"^\d{6}$"
    )

    device: str

    device_model: Optional[str] = None

    bpm: Optional[float] = None

    spo2: Optional[float] = None

    stress: Optional[float] = None

    timestamp: Optional[str] = None