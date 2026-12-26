import io
import json
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from pypdf import PdfReader

from clinscribe import assistant, auth, clinic, mailer, pdf, settings, transcription
from clinscribe.api import app
from clinscribe.models import Draft, Email

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
client = TestClient(app)


class FakeJwks:
    def get_signing_key_from_jwt(self, token):
        return jwt.PyJWK(json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())), algorithm="RS256")


@pytest.fixture(autouse=True)
def jwks(monkeypatch):
    monkeypatch.setattr(auth, "_jwks", FakeJwks())


def login(user, plan="u:premium_subscription", expires=60):
    now = int(time.time())
    token = jwt.encode({"sub": user, "pla": plan, "iat": now - 120, "exp": now + expires}, KEY, algorithm="RS256")
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("method, path", [("post", "/api/transcribe"), ("post", "/api/consultation"),
                                          ("post", "/api/prescription"), ("get", "/api/send"), ("post", "/api/send")])
def test_needs_an_active_plan(method, path):
    call = getattr(client, method)
    assert call(path).status_code == 401
    assert call(path, headers=login("u", expires=-60)).status_code == 401
    assert call(path, headers=login("u", plan="u:free_user")).status_code == 403


def test_transcribe(monkeypatch):
    seen = []
    monkeypatch.setattr(transcription, "transcribe", lambda audio, ext: seen.append((audio, ext)) or "hola")
    headers = login("a")
    ok = client.post("/api/transcribe", content=b"xx", headers={**headers, "Content-Type": "audio/webm;codecs=opus"})
    assert ok.json() == {"text": "hola"} and seen == [(b"xx", "webm")]
    assert client.post("/api/transcribe", content=b"xx", headers={**headers, "Content-Type": "text/plain"}).status_code == 415
    assert client.post("/api/transcribe", content=b"", headers={**headers, "Content-Type": "audio/webm"}).status_code == 422
    big = b"x" * (settings.MAX_AUDIO_BYTES + 1)
    assert client.post("/api/transcribe", content=big, headers={**headers, "Content-Type": "audio/webm"}).status_code == 413


def test_consultation_reports_origin_and_issues(monkeypatch):
    def quoted(text="", evidence=""):
        return {"text": text, "evidence": evidence}

    draft = Draft(
        summary="", findings=[], tests=[], warning_signs=[], patient_message="",
        reported=[{**quoted("Dolor de espalda", "me duele la espalda"), "kind": "symptom"}],
        diagnosis=quoted("Lumbalgia", "lumbalgia"),
        medications=[{"name": "Paracetamol", "dose": "1000 mg", "route": "", "frequency": "", "duration": "",
                      "instructions": "", "evidence": "paracetamol 500"}],
        instructions=[quoted("Reposo", "haga reposo absoluto")],
        follow_up=quoted("Control en 5 semanas", "vuelva en 5 días"),
    )
    monkeypatch.setattr(assistant, "structure", lambda visit: draft)
    body = {"transcript": "Me duele la espalda. Vuelva en 5 días.", "notes": "lumbalgia, paracetamol 500"}
    result = client.post("/api/consultation", json=body, headers=login("b")).json()

    assert result["reported"][0]["source"] == "audio" and not result["reported"][0]["issues"]
    assert result["diagnosis"]["source"] == "notes"
    assert result["medications"][0]["issues"] == ["The dose doesn't match what was said."]
    assert result["instructions"][0]["issues"] and result["follow_up"]["issues"]
    assert client.post("/api/consultation", json={"notes": "  "}, headers=login("b")).status_code == 422


def test_pdf(rx):
    response = client.post("/api/prescription", json=rx.model_dump(mode="json"), headers=login("c"))
    assert response.headers["content-type"] == "application/pdf"
    assert "prescription-frank-martin-2026-03-15.pdf" in response.headers["content-disposition"]
    text = PdfReader(io.BytesIO(response.content)).pages[0].extract_text()
    for expected in ("Dra. Lucía Peña", "Frank Martín", "March 15, 2026", "March 22, 2026", "Acetaminophen", "500 mg",
                     "very 8 hours", "Penicillin", clinic.ADDRESS, clinic.PHONE):
        assert expected in text


def test_long_prescription_keeps_everything(rx):
    rx.instructions = [f"Indicación {i} " + "texto " * 60 for i in range(30)]
    pages = PdfReader(io.BytesIO(pdf.render(rx))).pages
    text = "".join(page.extract_text() for page in pages)
    assert len(pages) > 2 and all(f"Indicación {i} " in text for i in range(30))


def test_rejects_names_the_font_cannot_print(rx):
    rx.patient.name = "李雷"
    assert client.post("/api/prescription", json=rx.model_dump(mode="json"), headers=login("c")).status_code == 422


def test_email(rx, monkeypatch):
    monkeypatch.setattr(settings, "MAIL_FROM", "clinic@example.com")
    rx.prescriber.name = "Dra. Lucía\nBcc: someone@example.com"
    message = mailer.build(Email(to="frank@example.com", message="Descanse.", prescription=rx), b"%PDF")
    assert message["To"] == "frank@example.com" and message["Bcc"] is None
    assert "back pain" not in message["Subject"]
    for kind in ("plain", "html"):
        text = message.get_body((kind,)).get_content()
        for expected in ("Frank Martín", "Descanse.", "Acute mechanical low back pain", "Acetaminophen 500 mg",
                         "very 8 hours", "Relative rest", "March 22, 2026", clinic.PHONE):
            assert expected in text
    assert [a.get_filename() for a in message.iter_attachments()] == ["prescription-frank-martin-2026-03-15.pdf"]


def test_email_escapes_what_was_typed(rx):
    rx.patient.name = "<script>x</script>"
    rx.medications[0].instructions = "<b>a & b</b>"
    page = mailer.html(rx, "<img src=x>")
    assert "<script>" not in page and "<b>" not in page and "<img src=x>" not in page
    assert "&lt;b&gt;a &amp; b&lt;/b&gt;" in page


def test_send_without_mail_server(rx, monkeypatch):
    monkeypatch.setattr(settings, "SMTP_HOST", "")
    body = {"to": "a@example.com", "prescription": rx.model_dump(mode="json")}
    assert client.post("/api/send", json=body, headers=login("d")).status_code == 503
    assert client.post("/api/send", json={**body, "to": "a@example.com, b@example.com"}, headers=login("d")).status_code == 422
