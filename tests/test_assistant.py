import json
from types import SimpleNamespace

import pytest

from clinscribe import assistant, settings
from clinscribe.models import ConsultationInput

RECORD = {
    "summary": "Dolor de garganta.",
    "reported": [{"text": "Dolor de garganta", "evidence": "me duele la garganta", "kind": "symptom"}],
    "findings": [],
    "diagnosis": {"text": "Faringitis", "evidence": "es faringitis"},
    "medications": [
        {
            "name": "Ibuprofeno", "dose": "400 mg", "route": "oral", "frequency": "cada 8 horas",
            "duration": "5 días", "instructions": "", "evidence": "ibuprofeno 400 cada 8 horas por 5 días",
        }
    ],
    "tests": [],
    "instructions": [],
    "follow_up": {"text": "", "evidence": ""},
    "warning_signs": [],
    "patient_message": "Tome el ibuprofeno como se indicó.",
}


class FakeClient:
    def __init__(self, answers):
        self.answers, self.calls = list(answers), []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

    def create(self, **kwargs):
        self.calls.append(kwargs)
        message = SimpleNamespace(content=self.answers.pop(0))
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


@pytest.fixture
def qwen(monkeypatch):
    def install(*answers):
        client = FakeClient(answers)
        monkeypatch.setattr(assistant, "_qwen", lambda: client)
        monkeypatch.setattr(settings, "STRUCTURE_PROVIDER", "qwen")
        return client

    return install


VISIT = ConsultationInput(transcript="me duele la garganta", notes="ibu 400 c/8h x5d")


def test_qwen_returns_a_validated_draft(qwen):
    client = qwen(json.dumps(RECORD))
    draft = assistant.structure(VISIT)
    assert draft.medications[0].name == "Ibuprofeno"
    call = client.calls[0]
    assert call["response_format"] == {"type": "json_object"}
    assert call["extra_body"] == {"enable_thinking": False}
    # json_object mode refuses to run unless the prompt says "json"
    assert "json" in call["messages"][0]["content"].lower()


def test_qwen_retries_once_on_invalid_json(qwen):
    client = qwen('{"summary": "x"}', json.dumps(RECORD))
    assert assistant.structure(VISIT).diagnosis.text == "Faringitis"
    assert len(client.calls) == 2
    assert client.calls[1]["messages"][-1]["role"] == "user"


def test_qwen_gives_up_after_two_bad_answers(qwen):
    qwen("not json", "still not json")
    with pytest.raises(ValueError):
        assistant.structure(VISIT)
