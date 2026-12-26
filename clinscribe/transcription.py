import base64

import httpx
from openai import OpenAI

from . import http, settings
from .drugs import all_names

MIME_TYPES = {
    "webm": "audio/webm",
    "m4a": "audio/mp4",
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "ogg": "audio/ogg",
    "flac": "audio/flac",
}

# 1 to 5. Higher values make Qwen replace words that merely sound alike.
DRUG_WEIGHT = 3

# Qwen answers with this error when the audio has no speech
NO_SPEECH = "ASR_RESPONSE_HAVE_NO_WORDS"


class TranscriptionError(Exception):
    pass


def transcribe(audio: bytes, extension: str) -> str:
    if settings.TRANSCRIBE_PROVIDER == "qwen":
        return _qwen(audio, extension)
    return _openai(audio, extension)


def _openai(audio: bytes, extension: str) -> str:
    result = OpenAI(timeout=110).audio.transcriptions.create(
        model=settings.TRANSCRIBE_MODEL,
        file=(f"visit.{extension}", audio),
        prompt="Medical consultation between a doctor and a patient. Includes drug names and doses.",
    )
    return result.text.strip()


def _qwen(audio: bytes, extension: str) -> str:
    if not settings.DASHSCOPE_API_KEY or not settings.QWEN_API_HOST:
        raise TranscriptionError("Set DASHSCOPE_API_KEY and QWEN_API_HOST to transcribe with Qwen.")

    encoded = base64.b64encode(audio).decode()
    data = f"data:{MIME_TYPES[extension]};base64,{encoded}"
    try:
        response = http.client.post(
            f"https://{settings.QWEN_API_HOST}/api/v1/services/aigc/multimodal-generation/generation",
            headers={"Authorization": f"Bearer {settings.DASHSCOPE_API_KEY}"},
            json={
                "model": settings.QWEN_ASR_MODEL,
                "input": {
                    "messages": [
                        {"role": "user", "content": [{"type": "input_audio", "input_audio": {"data": data}}]}
                    ]
                },
                "parameters": {
                    "format": extension,
                    "speaker_diarization_enabled": True,
                    "vocabulary": {drug: DRUG_WEIGHT for drug in all_names()},
                },
            },
        )
    except httpx.HTTPError as error:
        raise TranscriptionError("Could not reach Qwen. Check QWEN_API_HOST and try again.") from error

    try:
        body = response.json()
    except ValueError:
        body = {}
    if NO_SPEECH in (body.get("message") or "") or NO_SPEECH in (body.get("code") or ""):
        return ""
    if response.is_error or "output" not in body:
        reason = body.get("message") or body.get("code") or f"HTTP {response.status_code}"
        raise TranscriptionError(f"Qwen could not transcribe the audio: {reason}")
    return label_speakers(body["output"])


def label_speakers(output: dict) -> str:
    """One line per turn: 'Speaker 1: ...'"""
    turns: list[tuple[int, str]] = []
    for sentence in output.get("sentences") or []:
        text, speaker = sentence.get("text", "").strip(), sentence.get("speaker_id")
        if speaker is None:
            return (output.get("text") or "").strip()
        if not text:
            continue
        if turns and turns[-1][0] == speaker:
            turns[-1] = (speaker, f"{turns[-1][1]} {text}")
        else:
            turns.append((speaker, text))
    if not turns:
        return (output.get("text") or "").strip()
    return "\n".join(f"Speaker {speaker + 1}: {text}" for speaker, text in turns)
