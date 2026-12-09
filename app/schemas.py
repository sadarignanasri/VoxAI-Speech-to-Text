from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class TranscriptionUpdate(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


class TranscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    text: str
    language: str | None
    duration_seconds: float | None
    created_at: datetime
    updated_at: datetime
