import os
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Depends, File, UploadFile, HTTPException, Query
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, text
from starlette.concurrency import run_in_threadpool

from app.database import Base, engine, get_db
from app.models import Transcription
from app.schemas import TranscriptionUpdate, TranscriptionOut
from app.speech import transcribe_audio

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
MAX_AUDIO_BYTES = 25 * 1024 * 1024
SUPPORTED_LANGUAGE_CODES = {"en", "hi", "kn", "te", "ta", "ml", "bn", "mr", "gu", "pa", "ur", "es", "fr", "de", "ar", "ja", "zh", "pt", "ru"}

app = FastAPI(
    title="VoxAI Speech Intelligence",
    description="Multilingual speech transcription with history and CRUD management.",
    version="2.0.0",
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.on_event("startup")
def create_tables():
    Base.metadata.create_all(bind=engine)


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database connection failed") from exc


@app.post("/api/transcribe", response_model=TranscriptionOut)
async def create_transcription(
    audio: UploadFile = File(...),
    language: Optional[str] = Query(default=None, description="Optional ISO language code; omit for auto-detection"),
    db: Session = Depends(get_db),
):
    allowed_types = (
        "audio/", "video/webm", "application/octet-stream"
    )
    content_type = (audio.content_type or "").lower()
    if language:
        language = language.strip().lower()
        if language not in SUPPORTED_LANGUAGE_CODES:
            raise HTTPException(status_code=400, detail=f"Unsupported language code: {language}")
    if not any(content_type.startswith(item) for item in allowed_types):
        raise HTTPException(status_code=415, detail=f"Unsupported audio content type: {content_type}")

    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded audio file is empty.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds the 25 MB limit.")

    suffix = Path(audio.filename or "recording.webm").suffix or ".webm"
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp:
            temp.write(data)
            temp_path = temp.name

        transcript, detected_language = await run_in_threadpool(
            transcribe_audio, temp_path, language
        )

        if not transcript:
            raise HTTPException(status_code=422, detail="No speech was detected. Please try recording again.")

        record = Transcription(
            text=transcript,
            language=detected_language,
            duration_seconds=None,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Transcription failed: {type(exc).__name__}: {exc}") from exc
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
        await audio.close()


@app.get("/api/transcriptions", response_model=list[TranscriptionOut])
def list_transcriptions(
    q: str = Query(default="", max_length=200),
    language: str = Query(default="all", max_length=32),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    query = db.query(Transcription)
    if q.strip():
        query = query.filter(Transcription.text.ilike(f"%{q.strip()}%"))
    if language and language.lower() != "all":
        query = query.filter(Transcription.language == language)
    return query.order_by(desc(Transcription.created_at)).limit(limit).all()


@app.get("/api/stats")
def get_stats(db: Session = Depends(get_db)):
    total = db.query(func.count(Transcription.id)).scalar() or 0
    languages = db.query(func.count(func.distinct(Transcription.language))).filter(
        Transcription.language.isnot(None)
    ).scalar() or 0
    recent = db.query(Transcription).order_by(desc(Transcription.created_at)).first()
    return {
        "total_transcriptions": total,
        "languages_detected": languages,
        "latest_transcription_at": recent.created_at.isoformat() if recent else None,
    }


@app.get("/api/languages")
def get_languages(db: Session = Depends(get_db)):
    rows = db.query(Transcription.language).filter(
        Transcription.language.isnot(None)
    ).distinct().all()
    return {"languages": sorted([row[0] for row in rows if row[0]])}


@app.get("/api/transcriptions/{record_id}", response_model=TranscriptionOut)
def get_transcription(record_id: int, db: Session = Depends(get_db)):
    record = db.query(Transcription).filter(Transcription.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Transcription not found.")
    return record


@app.put("/api/transcriptions/{record_id}", response_model=TranscriptionOut)
def update_transcription(record_id: int, payload: TranscriptionUpdate, db: Session = Depends(get_db)):
    record = db.query(Transcription).filter(Transcription.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Transcription not found.")
    record.text = payload.text.strip()
    if not record.text:
        raise HTTPException(status_code=422, detail="Transcription text cannot be empty.")
    db.commit()
    db.refresh(record)
    return record


@app.delete("/api/transcriptions/{record_id}")
def delete_transcription(record_id: int, db: Session = Depends(get_db)):
    record = db.query(Transcription).filter(Transcription.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Transcription not found.")
    db.delete(record)
    db.commit()
    return {"message": "Transcription deleted successfully.", "id": record_id}


@app.get("/api/transcriptions/{record_id}/export")
def export_transcription(record_id: int, db: Session = Depends(get_db)):
    record = db.query(Transcription).filter(Transcription.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Transcription not found.")
    language = record.language or "unknown"
    body = (
        f"VoxAI Transcription #{record.id}\n"
        f"Language: {language}\n"
        f"Created: {record.created_at.isoformat()}\n\n"
        f"{record.text}\n"
    )
    return PlainTextResponse(
        body,
        headers={"Content-Disposition": f'attachment; filename="transcription-{record.id}.txt"'},
    )
