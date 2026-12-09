
import os
import re
from functools import lru_cache

from dotenv import load_dotenv
from faster_whisper import WhisperModel
from indic_transliteration import sanscript

load_dotenv()


@lru_cache(maxsize=1)
def get_model():
    model_size = os.getenv("WHISPER_MODEL", "base")
    device = os.getenv("WHISPER_DEVICE", "cpu")
    compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8")

    print(f"Loading Whisper model: {model_size}")

    return WhisperModel(
        model_size,
        device=device,
        compute_type=compute_type
    )


def convert_native_script(text, language):
    if not re.search(r"[\u0900-\u097F]", text):
        return text

    script_map = {
        "te": sanscript.TELUGU,
        "kn": sanscript.KANNADA
    }

    target_script = script_map.get(language)

    if not target_script:
        return text

    try:
        return sanscript.transliterate(
            text,
            sanscript.DEVANAGARI,
            target_script
        )
    except Exception as error:
        print("Script conversion error:", error)
        return text


def transcribe_audio(file_path: str, language: str | None = None):
    model = get_model()

    prompts = {
        "te": (
            "ఈ ఆడియో తెలుగు భాషలో ఉంది. "
            "మాట్లాడిన తెలుగు పదాలను తెలుగు లిపిలోనే రాయండి. "
            "ఆంగ్ల పదాలు మాట్లాడితే వాటిని ఆంగ్లంలోనే రాయండి."
        ),
        "kn": "ಕನ್ನಡ ಭಾಷೆಯಲ್ಲಿ ಮಾತನಾಡಿದ ಪದಗಳನ್ನು ಕನ್ನಡ ಲಿಪಿಯಲ್ಲಿ ಬರೆಯಿರಿ."
    }

    # Improve recognition accuracy specifically for Telugu.
    if language == "te":
        beam_size = 5
        best_of = 5
    else:
        beam_size = 1
        best_of = 1

    segments, info = model.transcribe(
        file_path,
        task="transcribe",
        language=language or None,
        initial_prompt=prompts.get(language),
        beam_size=beam_size,
        best_of=best_of,
        vad_filter=False,
        condition_on_previous_text=False
    )

    parts = []

    for segment in segments:
        piece = segment.text.strip()
        if piece:
            parts.append(piece)

    transcript = " ".join(parts).strip()
    detected_language = language or info.language

    if detected_language in ("te", "kn") and transcript:
        transcript = convert_native_script(
            transcript,
            detected_language
        )

    return transcript, detected_language
