import io
import wave

import numpy as np
import pytest
from fastapi.testclient import TestClient

from ai_engine.audio import SR, Quality
from backend.app.main import create_app
from backend.app.settings import Settings


class FakeEngine:
    """Stands in for the neural models: a positive DC offset means 'synthetic'."""

    loaded = True
    version = "fake-engine"
    heard = ""

    def quality(self, audio):
        if len(audio) == 0 or float(np.sqrt(np.mean(audio**2))) < 0.004:
            return Quality("silent", 0.0, "No audible signal")
        seconds = len(audio) / SR
        if seconds < 1.0:
            return Quality("insufficient_evidence", seconds, "Too little speech to judge")
        return Quality("usable", seconds, "Clear speech")

    def score(self, audio):
        return 0.95 if float(np.mean(audio)) > 0 else 0.05

    def embed(self, audio):
        vector = np.array([1.0, 0.0]) if float(np.mean(audio)) > 0 else np.array([0.0, 1.0])
        return vector.astype(np.float32)

    def similarity(self, a, b):
        return 0.9 if float(np.dot(a, b)) > 0.5 else 0.2

    def transcribe(self, audio, language):
        return self.heard


def pcm(kind: str, seconds: float) -> np.ndarray:
    t = np.arange(int(SR * seconds)) / SR
    tone = 0.1 * np.sin(2 * np.pi * 220 * t)
    offset = {"fake": 0.2, "real": -0.2, "silent": 0.0}[kind]
    return (np.zeros_like(tone) if kind == "silent" else tone + offset).astype(np.float32)


def wav(kind: str, seconds: float = 4.0) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes((pcm(kind, seconds) * 32767).astype(np.int16).tobytes())
    return buffer.getvalue()


@pytest.fixture
def engine():
    return FakeEngine()


@pytest.fixture
def client(tmp_path, engine):
    settings = Settings(data_dir=tmp_path, secret="test-secret-that-is-long-enough-32b", frontend_dir=None)
    with TestClient(create_app(settings, engine)) as test_client:
        yield test_client


def login(client, role="user"):
    credentials = {"user": "user123", "analyst": "analyst123", "admin": "admin123"}
    response = client.post("/api/auth/login",
                           json={"email": f"{role}@voiceguard.demo", "password": credentials[role]})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}
