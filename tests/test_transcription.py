import base64
import json

import httpx
import pytest

from clinscribe import http, settings, transcription
from clinscribe.drugs import all_names
from clinscribe.transcription import TranscriptionError, label_speakers, transcribe


@pytest.fixture
def qwen(monkeypatch):
    monkeypatch.setattr(settings, "TRANSCRIBE_PROVIDER", "qwen")
    monkeypatch.setattr(settings, "DASHSCOPE_API_KEY", "sk-test")
    monkeypatch.setattr(settings, "QWEN_API_HOST", "ws.ap-southeast-1.maas.aliyuncs.com")
    sent = []

    def answer(response):
        transport = httpx.MockTransport(lambda request: sent.append(request) or response)
        monkeypatch.setattr(http, "client", httpx.Client(transport=transport))
        return sent

    return answer


def sentence(speaker, text):
    return {"speaker_id": speaker, "text": text}


def test_joins_consecutive_sentences_of_a_speaker():
    output = {"sentences": [sentence(0, "¿Qué le pasa?"), sentence(1, "Me duele la espalda."),
                            sentence(1, "No duermo."), sentence(0, "Bien.")]}
    assert label_speakers(output) == (
        "Speaker 1: ¿Qué le pasa?\nSpeaker 2: Me duele la espalda. No duermo.\nSpeaker 1: Bien."
    )


@pytest.mark.parametrize("output", [{"text": " Hola "}, {"text": "Hola", "sentences": [sentence(None, "Hola")]}])
def test_plain_text_when_speakers_are_unknown(output):
    assert label_speakers(output) == "Hola"


def test_silence_is_empty():
    assert label_speakers({"text": "", "sentences": []}) == "" and label_speakers({}) == ""


def test_request(qwen):
    sent = qwen(httpx.Response(200, json={"output": {"text": "Hola", "sentences": [sentence(0, "Hola")]}}))
    assert transcribe(b"abc", "webm") == "Speaker 1: Hola"

    request = sent[0]
    body = json.loads(request.content)
    data = body["input"]["messages"][0]["content"][0]["input_audio"]["data"]
    assert request.url.host == "ws.ap-southeast-1.maas.aliyuncs.com"
    assert request.headers["Authorization"] == "Bearer sk-test"
    assert data == "data:audio/webm;base64," + base64.b64encode(b"abc").decode()
    assert body["parameters"]["format"] == "webm" and body["parameters"]["speaker_diarization_enabled"] is True
    assert body["parameters"]["vocabulary"]["paracetamol"] == transcription.DRUG_WEIGHT


@pytest.mark.parametrize(
    "response, reason",
    [
        (httpx.Response(401, json={"code": "InvalidApiKey", "message": "Invalid API-key provided."}), "Invalid API-key"),
        (httpx.Response(502, text="<html>"), "HTTP 502"),
        (httpx.Response(200, json={"code": "InvalidParameter"}), "InvalidParameter"),
    ],
)
def test_explains_failures(qwen, response, reason):
    qwen(response)
    with pytest.raises(TranscriptionError, match=reason):
        transcribe(b"abc", "wav")


@pytest.mark.parametrize("field", ["code", "message"])
def test_audio_without_speech_is_empty_and_not_an_error(qwen, field):
    qwen(httpx.Response(400, json={field: "ASR_RESPONSE_HAVE_NO_WORDS"}))
    assert transcribe(b"audio", "webm") == ""


def test_drug_list_fits_the_api_limits():
    names = all_names()
    assert len(names) == len(set(names)) <= 2000
    assert all(len(name) <= 15 for name in names if not name.isascii())
    assert all(len(name.split()) <= 7 for name in names)
