import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

from clinscribe import settings  # noqa: E402
from clinscribe.models import DraftMedication, Prescription  # noqa: E402


@pytest.fixture(autouse=True)
def secret(monkeypatch):
    monkeypatch.setattr(settings, "PRESCRIPTION_SECRET", "test-secret")
    monkeypatch.setattr(settings, "PUBLIC_URL", "https://clinscribe.example")


@pytest.fixture
def med():
    def build(name="Paracetamol", dose="", frequency="", duration="", evidence=""):
        return DraftMedication(
            name=name, dose=dose, route="", frequency=frequency,
            duration=duration, instructions="", evidence=evidence,
        )
    return build


@pytest.fixture
def rx():
    return Prescription(
        date="2026-03-15",
        prescriber={"name": "Dra. Lucía Peña", "specialty": "Family Medicine", "license": "48221"},
        patient={"name": "Frank Martín"},
        allergies="Penicillin",
        diagnosis="Acute mechanical low back pain",
        medications=[{"name": "Acetaminophen", "dose": "500 mg", "frequency": "every 8 hours", "duration": "5 days"}],
        instructions=["Relative rest"],
    )
