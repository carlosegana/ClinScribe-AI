"""Signed links that show whether a prescription is authentic, without storing it anywhere."""

import base64
import hashlib
import hmac
import json
import zlib
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from . import settings
from .models import Prescription

# Pacific time. Good enough for something that expires at the end of a day.
CLINIC_TIME = timezone(timedelta(hours=-8))

# Longer links make a QR code too dense for a phone to read from paper
MAX_LENGTH = 700

SIGNATURE_BYTES = 16


class SigningError(Exception):
    pass


@dataclass
class Seal:
    number: str
    url: str


def _signature(data: bytes) -> bytes:
    if not settings.PRESCRIPTION_SECRET:
        raise SigningError("Set PRESCRIPTION_SECRET on the server to issue prescriptions.")
    return hmac.new(settings.PRESCRIPTION_SECRET.encode(), b"prescription:" + data, hashlib.sha256).digest()


def _number(signature: bytes) -> str:
    code = base64.b32encode(signature[:5]).decode()
    return f"{code[:4]}-{code[4:]}"


def initials(name: str) -> str:
    return "".join(f"{word[0].upper()}." for word in name.split() if word[0].isalpha())


def _token(rx: Prescription, medications: list[list[str]]) -> tuple[str, bytes]:
    fields = [
        rx.date.isoformat(), rx.expires.isoformat(), initials(rx.patient.name),
        rx.prescriber.name, rx.prescriber.license, medications, len(rx.medications),
    ]
    data = zlib.compress(json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode(), 9)
    signature = _signature(data)[:SIGNATURE_BYTES]
    return base64.urlsafe_b64encode(signature + data).decode().rstrip("="), signature


def seal(rx: Prescription) -> Seal:
    medications = [[" ".join(filter(None, (m.name, m.dose))), m.frequency, m.duration] for m in rx.medications]
    token, signature = _token(rx, medications)
    while len(token) > MAX_LENGTH and medications:
        medications.pop()
        token, signature = _token(rx, medications)
    # After the # so the browser never sends it as part of the address, and it stays out of server logs
    return Seal(_number(signature), f"{settings.PUBLIC_URL}/verify#{token}")


def verify(token: str) -> dict | None:
    """What was signed, or None when the token was altered or made up."""
    try:
        raw = base64.b64decode(token + "=" * (-len(token) % 4), altchars=b"-_", validate=True)
    except ValueError:
        return None
    signature, data = raw[:SIGNATURE_BYTES], raw[SIGNATURE_BYTES:]
    if not hmac.compare_digest(signature, _signature(data)[:SIGNATURE_BYTES]):
        return None

    issued, expires, patient, prescriber, license, medications, total = json.loads(zlib.decompress(data))
    today = datetime.now(CLINIC_TIME).date()
    return {
        "number": _number(signature),
        "status": "valid" if today <= date.fromisoformat(expires) else "expired",
        "issued": issued,
        "expires": expires,
        "patient": patient,
        "prescriber": prescriber,
        "license": license,
        "medications": [{"name": n, "frequency": f, "duration": d} for n, f, d in medications],
        "omitted": total - len(medications),
    }
