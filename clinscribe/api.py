import logging

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from openai import OpenAIError

from . import assistant, checks, mailer, pdf, settings, signing, transcription
from .auth import RateLimit, subscriber
from .models import ConsultationInput, Email, Prescription, SignedToken

log = logging.getLogger("clinscribe")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

AUDIO_TYPES = {
    "audio/webm": "webm",
    "video/webm": "webm",
    "audio/mp4": "m4a",
    "audio/m4a": "m4a",
    "audio/x-m4a": "m4a",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/ogg": "ogg",
    "audio/flac": "flac",
}


async def audio_body(request: Request) -> bytes:
    if int(request.headers.get("content-length") or 0) > settings.MAX_AUDIO_BYTES:
        raise HTTPException(413, "That audio is too large to upload in one piece.")
    body = await request.body()
    if not body:
        raise HTTPException(422, "The recording is empty.")
    if len(body) > settings.MAX_AUDIO_BYTES:
        raise HTTPException(413, "That audio is too large to upload in one piece.")
    return body


@app.post("/api/transcribe")
def transcribe(
    request: Request,
    user: str = Depends(RateLimit(60)),
    audio: bytes = Depends(audio_body),
):
    kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if kind not in AUDIO_TYPES:
        raise HTTPException(415, "Use an MP3, M4A, WAV, OGG, FLAC or WebM file.")
    return {"text": transcription.transcribe(audio, AUDIO_TYPES[kind])}


@app.post("/api/consultation")
def consultation(visit: ConsultationInput, user: str = Depends(RateLimit(10))):
    if not visit.transcript.strip() and not visit.notes.strip():
        raise HTTPException(422, "Record the visit or write a note first.")
    try:
        draft = assistant.structure(visit)
    except ValueError:
        log.exception("could not structure the visit")
        raise HTTPException(502, "The assistant returned an unusable answer. Try again.")
    return checks.review(draft, visit.notes, visit.transcript)


@app.post("/api/prescription")
def prescription(rx: Prescription, user: str = Depends(RateLimit(30))):
    name = mailer.filename(rx)
    return Response(
        pdf.render(rx),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"},
    )


@app.get("/api/send")
def mail_status(user: str = Depends(subscriber)):
    return {"configured": mailer.is_configured()}


@app.post("/api/send")
def send(email: Email, user: str = Depends(RateLimit(5))):
    if not mailer.is_configured():
        raise HTTPException(503, "Email is not set up on this server yet. Download the PDF instead.")
    try:
        mailer.send(email, pdf.render(email.prescription))
    except mailer.MailError as error:
        log.exception("prescription email failed")
        raise HTTPException(502, str(error))
    return {"sent": True}


@app.post("/api/verify")
def verify(body: SignedToken):
    """Public: anyone holding the prescription can check it."""
    return signing.verify(body.token) or {"status": "invalid"}


@app.exception_handler(OpenAIError)
def openai_failed(request: Request, error: OpenAIError):
    log.error("model api: %s", error)
    reason = getattr(error, "message", None) or str(error)
    return JSONResponse({"detail": f"The AI provider could not process the request: {reason}"}, status_code=502)


@app.exception_handler(transcription.TranscriptionError)
def transcription_failed(request: Request, error: transcription.TranscriptionError):
    log.error("transcription failed", exc_info=error)
    return JSONResponse({"detail": str(error)}, status_code=502)


@app.exception_handler(signing.SigningError)
def signing_failed(request: Request, error: signing.SigningError):
    return JSONResponse({"detail": str(error)}, status_code=503)


@app.exception_handler(pdf.UnsupportedText)
def unsupported_text(request: Request, error: pdf.UnsupportedText):
    return JSONResponse({"detail": str(error)}, status_code=422)
