"""The models behind the API: detector, speaker match, speech-to-text."""
from __future__ import annotations

import logging
import os
import threading

import numpy as np

from .audio import SR, assess_quality
from .detector import Detector
from .speaker import SpeakerModel, load_threshold

log = logging.getLogger("voiceguard")

WHISPER_MODEL = os.environ.get("VG_WHISPER_MODEL") or "small"


class Engine:
    def __init__(self) -> None:
        self.detector = Detector()
        self.loaded = True
        self.version = self.detector.version
        self._speaker = None
        self._whisper = None
        self._load = threading.Lock()
        self.speaker_threshold = load_threshold()

    def warm_up(self) -> None:
        """Load every model now, so the first call of a demo is not the slow one."""
        noise = np.random.default_rng(0).normal(0, 0.1, SR * 4).astype(np.float32)
        self.score(noise)
        try:
            self.embed(noise)
        except Exception as error:  # speaker match is optional
            log.warning("speaker model unavailable: %s", type(error).__name__)
        self.transcribe(noise, "en")

    def quality(self, audio: np.ndarray):
        return assess_quality(audio)

    def score(self, audio: np.ndarray) -> float:
        return self.detector.score(audio)

    # ---- speaker identity --------------------------------------------------

    def embed(self, audio: np.ndarray) -> np.ndarray:
        with self._load:
            if self._speaker is None:
                self._speaker = SpeakerModel()
        return self._speaker.embed(audio)

    def similarity(self, a: np.ndarray, b: np.ndarray) -> float:
        """Map cosine onto the UI scale: the decision threshold sits at 0.68."""
        cosine = float(np.dot(a, b))
        t = self.speaker_threshold
        weak = max(t - 0.15, t / 2)
        return round(float(np.interp(cosine, [-1.0, 0.0, weak, t, 1.0], [0.0, 0.1, 0.45, 0.68, 1.0])), 3)

    # ---- speech to text ----------------------------------------------------

    def transcribe(self, audio: np.ndarray, language: str) -> str:
        """Used for intent rules only. The text is never stored or logged."""
        with self._load:
            if self._whisper is None:
                from faster_whisper import WhisperModel

                try:
                    self._whisper = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
                except Exception as error:  # offline first run, etc.
                    log.warning("speech-to-text unavailable: %s", type(error).__name__)
                    self._whisper = False
        if not self._whisper:
            return ""
        segments, _ = self._whisper.transcribe(
            audio, language=language if language in ("en", "hi", "mr") else None,
            beam_size=1, condition_on_previous_text=False, vad_filter=True)
        return " ".join(s.text for s in segments)
