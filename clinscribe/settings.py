import os
import ssl

import certifi


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


OPENAI_MODEL = _env("OPENAI_MODEL") or "gpt-6-luna"
TRANSCRIBE_MODEL = _env("TRANSCRIBE_MODEL") or "gpt-transcribe"

DASHSCOPE_API_KEY = _env("DASHSCOPE_API_KEY")
QWEN_API_HOST = _env("QWEN_API_HOST").removeprefix("https://").split("/")[0]
QWEN_ASR_MODEL = _env("QWEN_ASR_MODEL") or "qwen-audio-3.1-asr-flash"

QWEN_MODEL = _env("QWEN_MODEL") or "qwen-flash"

# "qwen" or "openai". Qwen is used as soon as its key is set.
_DEFAULT_PROVIDER = "qwen" if DASHSCOPE_API_KEY else "openai"
TRANSCRIBE_PROVIDER = _env("TRANSCRIBE_PROVIDER").lower() or _DEFAULT_PROVIDER
STRUCTURE_PROVIDER = _env("STRUCTURE_PROVIDER").lower() or _DEFAULT_PROVIDER

CLERK_JWKS_URL = _env("CLERK_JWKS_URL")
REQUIRED_PLAN = os.getenv("REQUIRED_PLAN", "premium_subscription").strip()

# Signs the QR codes. Changing it invalidates the ones already printed.
PRESCRIPTION_SECRET = _env("PRESCRIPTION_SECRET") or _env("CLERK_SECRET_KEY")

# Where the QR codes point to
_VERCEL_HOST = _env("VERCEL_PROJECT_PRODUCTION_URL")
PUBLIC_URL = (_env("PUBLIC_URL") or (f"https://{_VERCEL_HOST}" if _VERCEL_HOST else "http://localhost:3000")).rstrip("/")

SMTP_HOST = _env("SMTP_HOST")
SMTP_PORT = int(_env("SMTP_PORT") or 465)
SMTP_USER = _env("SMTP_USER")
SMTP_PASSWORD = _env("SMTP_PASSWORD")
MAIL_FROM = _env("MAIL_FROM") or SMTP_USER

# Vercel rejects request bodies over 4.5 MB
MAX_AUDIO_BYTES = 4 * 1024 * 1024

# Python on macOS often ships without root certificates
SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
