import base64
from datetime import timedelta
from hashlib import sha256

import pytest
from fastapi.testclient import TestClient

from clinscribe import settings, signing
from clinscribe.api import app
from clinscribe.models import Medication

client = TestClient(app)


def token(rx):
    url = signing.seal(rx).url
    assert url.startswith("https://clinscribe.example/verify#")
    return url.split("#")[1]


def check(value):
    return client.post("/api/verify", json={"token": value}).json()


def test_a_prescription_lasts_seven_days_by_default(rx):
    today = signing.datetime.now(signing.CLINIC_TIME).date()
    for age, status in ((0, "valid"), (7, "valid"), (8, "expired")):
        rx.date = today - timedelta(days=age)
        assert check(token(rx))["status"] == status
    rx.valid_days = 30
    assert check(token(rx))["status"] == "valid"


def test_shows_what_the_pharmacy_needs_and_no_more(rx):
    result = check(token(rx))
    assert result["medications"] == [{"name": "Acetaminophen 500 mg", "frequency": "every 8 hours", "duration": "5 days"}]
    assert result["patient"] == "F.M." and result["number"] == signing.seal(rx).number
    assert "back pain" not in str(result) and "Penicillin" not in str(result)


def test_rejects_altered_and_made_up_codes(rx, monkeypatch):
    good = token(rx)
    raw = bytearray(base64.urlsafe_b64decode(good + "=" * (-len(good) % 4)))
    for position in (0, 15, 16, len(raw) - 1):
        altered = bytearray(raw)
        altered[position] ^= 1
        assert check(base64.urlsafe_b64encode(altered).decode().rstrip("=")) == {"status": "invalid"}
    for value in ("", "a", "ñ", "%%%", good[:-4]):
        assert check(value) == {"status": "invalid"}
    monkeypatch.setattr(settings, "PRESCRIPTION_SECRET", "another")
    assert check(good) == {"status": "invalid"}


def test_changing_anything_signed_changes_the_number(rx):
    number = signing.seal(rx).number
    rx.medications[0].dose = "1000 mg"
    assert signing.seal(rx).number != number


def test_long_prescriptions_keep_the_code_readable(rx):
    rx.medications = [Medication(name=sha256(str(i).encode()).hexdigest()[:40], dose=f"{i} mg") for i in range(1, 31)]
    value = token(rx)
    result = check(value)
    assert len(value) <= signing.MAX_LENGTH
    assert result["omitted"] > 0 and len(result["medications"]) + result["omitted"] == 30


def test_needs_a_secret(rx, monkeypatch):
    monkeypatch.setattr(settings, "PRESCRIPTION_SECRET", "")
    with pytest.raises(signing.SigningError):
        signing.seal(rx)
    assert client.post("/api/verify", json={"token": "abcd"}).status_code == 503
