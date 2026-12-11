# VoxAI — Multilingual Speech-to-Text

Python + FastAPI + Faster-Whisper + PostgreSQL.

## Features
- Microphone recording processed in short sequential audio segments (near-real-time, not word-by-word streaming).
- Automatic language detection using Faster-Whisper.
- PostgreSQL-backed transcription history.
- Search and language filtering.
- Create, read, update, delete, and TXT export.
- Dashboard statistics and API documentation.

## Setup (Windows PowerShell)
1. Install Python 3.12, PostgreSQL, and FFmpeg. Ensure `ffmpeg` is available on PATH.
2. Create and activate a virtual environment:
   ```powershell
   py -3.12 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
3. Install packages:
   ```powershell
   python -m pip install --upgrade pip
   pip install -r requirements.txt
   ```
4. Create database in pgAdmin or Query Tool:
   ```sql
   CREATE DATABASE speech_to_text_db;
   ```
5. Copy `.env.example` to `.env`, then replace `YOUR_PASSWORD` with the PostgreSQL password.
6. Start:
   ```powershell
   python -m uvicorn app.main:app --reload
   ```
7. Open http://127.0.0.1:8000 and API docs at http://127.0.0.1:8000/docs.

The first model load downloads the Faster-Whisper model. This can take time.
For a slower PC, change `WHISPER_MODEL=small` to `base` in `.env`.

## API
- `GET /api/health`
- `POST /api/transcribe` (multipart field: `audio`)
- `GET /api/stats`
- `GET /api/languages`
- `GET /api/transcriptions?q=&language=&limit=`
- `GET /api/transcriptions/{id}`
- `PUT /api/transcriptions/{id}` with JSON `{ "text": "..." }`
- `DELETE /api/transcriptions/{id}`
- `GET /api/transcriptions/{id}/export`

## Notes
- Language examples shown in the UI are illustrative. Actual recognition depends on Faster-Whisper's supported languages, audio quality, and model accuracy.
- Mixed-language speech can be less accurate than single-language speech.
- The microphone is processed in short segments; this is near-real-time segment transcription, not a true streaming ASR socket.
- The application currently has no user authentication. Do not expose it publicly with private data until authentication and production security are added.

## Troubleshooting

If the application does not start:

- Check that all required dependencies are installed.
- Verify that environment variables are configured.
- Ensure the backend server is running.
