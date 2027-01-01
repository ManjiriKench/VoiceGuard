"""Turning audio into InferenceResult dicts: whole files and live streams."""
from __future__ import annotations

import time
from collections import deque

import numpy as np

from ai_engine.audio import SR
from ai_engine.intent import Intent, challenge_matches, detect

from .db import now
from .risk import SessionRisk, evaluate_risk

UNSCORABLE = ("silent", "insufficient_evidence")
HOP, WINDOW, MIN_SPEECH = 1.5, 4.0, 2.5
INTENT_EVERY, INTENT_WINDOW, CHALLENGE_SECONDS = 6.0, 10.0, 15.0


def apply_intent(context: dict | None, heard: Intent) -> dict | None:
    """Add what the caller actually said to the typed-in context. Only ever raises risk."""
    if not (heard.urgency or heard.secrecy or heard.otp or heard.amount):
        return context
    merged = dict(context) if context else {
        "claimed_caller": "Unknown caller", "claimed_role": "Unknown", "transaction_amount": 0,
        "transaction_purpose": "Request heard in call", "caller_known": True, "urgency_claimed": False,
        "confidentiality_requested": False, "independent_verification_completed": False}
    merged["urgency_claimed"] = merged["urgency_claimed"] or heard.urgency
    merged["confidentiality_requested"] = merged["confidentiality_requested"] or heard.secrecy or heard.otp
    merged["transaction_amount"] = max(merged["transaction_amount"], heard.amount)
    return merged


def inference(engine, session_id, sequence, started, quality, assessment) -> dict:
    return {
        "session_id": session_id,
        "sequence": sequence,
        "model_version": engine.version,
        "audio_quality": quality,
        "synthetic_score": None,
        "speaker_similarity": None,
        **{k: assessment[k] for k in ("risk_index", "risk_level", "recommended_action", "evidence")},
        "analysis_latency_ms": round((time.perf_counter() - started) * 1000),
        "timestamp": now(),
        "is_simulated": False,
    }


def _segment_level(score: float) -> tuple[str, str]:
    if score >= 0.72:
        return "HIGH", "Sounds synthetic"
    if score >= 0.45:
        return "VERIFY", "Unclear, review"
    return "LOW", "No synthetic cues found"


def score_clip(engine, audio):
    """Speech gate, then score 5 s segments. Returns (quality, segments, score or None)."""
    overall = engine.quality(audio)
    segments, weights, step = [], [], 5 * SR
    start = 0
    while start < len(audio):
        end = start + step if len(audio) - start - step >= 2 * SR else len(audio)
        chunk = audio[start:end]
        quality = engine.quality(chunk)
        if quality.quality not in UNSCORABLE:
            score = engine.score(chunk)
            level, note = _segment_level(score)
            segments.append({"start_sec": round(start / SR, 1), "end_sec": round(end / SR, 1),
                             "synthetic_score": round(score, 3), "risk_level": level, "note": note})
            weights.append(max(quality.speech_seconds, 0.1))
        start = end

    score = None
    if segments and overall.quality not in UNSCORABLE:
        scores = [s["synthetic_score"] for s in segments]
        score = float(np.average(scores, weights=weights))
        # a spliced file: two neighbouring synthetic segments count even if the rest is genuine
        for a, b in zip(scores, scores[1:]):
            if a >= 0.72 and b >= 0.72:
                score = max(score, (a + b) / 2)
        score = round(score, 3)
    return overall, segments, score


def analyze_clip(engine, session_id, audio, language, context, thresholds, reference):
    started = time.perf_counter()
    overall, segments, score = score_clip(engine, audio)

    similarity = None
    if reference is not None and score is not None:
        similarity = engine.similarity(engine.embed(audio), reference)

    if score is not None:
        context = apply_intent(context, detect(engine.transcribe(audio[: SR * 60], language)))

    assessment = evaluate_risk(score, similarity, overall.quality, context, thresholds)
    result = inference(engine, session_id, 1, started, overall.quality, assessment)
    result.update(synthetic_score=score, speaker_similarity=similarity)
    return result, segments, context


class LiveSession:
    """One call. Audio lives only in small in-memory buffers, wiped on close()."""

    def __init__(self, engine, session_id, owner, source_label, language, context, thresholds, reference):
        self.engine, self.id, self.owner = engine, session_id, owner
        self.source_label, self.language, self.context = source_label, language, context
        self.thresholds, self.reference = thresholds, reference
        self.started_at = now()
        self.samples = 0
        self.next_eval = int(SR * 1.0)
        self.intent_due = int(SR * INTENT_EVERY)
        self.sequence = 0
        self.risk = SessionRisk()
        self.scores: deque = deque(maxlen=3)
        self.timeline: deque = deque(maxlen=200)
        self.events: list[dict] = []
        self.last_level = None
        self.heard = Intent()
        self.challenge: str | None = None
        self.challenge_passed: bool | None = None
        self._window = np.zeros(0, dtype=np.float32)
        self._speech = np.zeros(0, dtype=np.float32)
        self._reply = np.zeros(0, dtype=np.float32)
        self.event("info", "SYSTEM", "Monitoring started. Audio is analysed in memory and not stored.")

    def event(self, severity: str, category: str, message: str) -> None:
        self.events.insert(0, {"id": f"EV-{self.id}-{len(self.events) + 1}", "timestamp": now(),
                               "severity": severity, "category": category, "message": message})
        del self.events[60:]

    def feed(self, chunk: np.ndarray) -> list[dict]:
        """Append audio and return a result for every hop boundary it crosses."""
        results = []
        while len(chunk):
            take = max(1, self.next_eval - self.samples)
            part, chunk = chunk[:take], chunk[take:]
            self.samples += len(part)
            self._window = np.concatenate([self._window, part])[-int(SR * WINDOW) :]
            self._speech = np.concatenate([self._speech, part])[-int(SR * INTENT_WINDOW) :]
            if self.challenge and len(self._reply) < SR * CHALLENGE_SECONDS:
                self._reply = np.concatenate([self._reply, part])
            if self.samples >= self.next_eval:
                results.append(self._evaluate())
                self.next_eval += int(SR * HOP)
        return results

    def _evaluate(self) -> dict:
        started = time.perf_counter()
        elapsed = self.samples / SR
        self.sequence += 1
        score = similarity = None
        if elapsed < MIN_SPEECH:
            quality = "low_speech"
        else:
            quality = self.engine.quality(self._window).quality
            if quality in UNSCORABLE:
                self.scores.clear()
            else:
                self.scores.append(self.engine.score(self._window))
                score = round(float(np.median(self.scores)), 3)
                # short clips compare poorly, so wait for a full window
                if self.reference is not None and len(self._window) >= SR * WINDOW:
                    similarity = self.engine.similarity(self.engine.embed(self._window), self.reference)

        assessment = evaluate_risk(score, similarity, quality if score is not None else "insufficient_evidence",
                                   self.context, self.thresholds)
        if elapsed < MIN_SPEECH:
            assessment["evidence"] = [f"Collecting speech ({elapsed:.1f}s of {MIN_SPEECH:.1f}s minimum)"]
        sustained = self.risk.add(assessment)
        result = inference(self.engine, self.id, self.sequence, started, quality, sustained)
        result.update(synthetic_score=score, speaker_similarity=similarity,
                      window_start_sec=round(max(0.0, elapsed - WINDOW), 1), window_end_sec=round(elapsed, 1))
        self.timeline.append(result)

        level = result["risk_level"]
        if level != self.last_level:
            self.last_level = level
            severity = {"HIGH": "critical", "VERIFY": "warning", "LOW": "success"}.get(level, "info")
            index = "" if result["risk_index"] is None else f" (index {result['risk_index']})"
            self.event(severity, "RISK", f"Risk state changed to {level}{index}")
            if level == "HIGH":
                self.event("critical", "POLICY", "Independent verification required before any payment.")
        return result

    # ---- speech to text (run off the audio path) ---------------------------

    def take_intent_audio(self) -> np.ndarray | None:
        if self.samples < self.intent_due:
            return None
        self.intent_due = self.samples + int(SR * INTENT_EVERY)
        return self._speech.copy()

    def listen(self, audio: np.ndarray) -> None:
        """Transcribe, keep only the flags, discard the words."""
        if self.engine.quality(audio).quality in UNSCORABLE:
            return
        found = detect(self.engine.transcribe(audio, self.language))
        for flag, label in (("urgency", "Urgency"), ("secrecy", "Secrecy"), ("otp", "OTP or password request")):
            if getattr(found, flag) and not getattr(self.heard, flag):
                setattr(self.heard, flag, True)
                self.event("warning", "AI", f"{label} heard in the call")
        if found.amount > self.heard.amount:
            self.heard.amount = found.amount
            self.event("warning", "AI", f"Amount mentioned in the call: ₹{found.amount}")
        self.context = apply_intent(self.context, self.heard)

    def start_challenge(self, phrase: str) -> None:
        self.challenge, self.challenge_passed = phrase, None
        self._reply = np.zeros(0, dtype=np.float32)
        self.event("info", "POLICY", "Caller asked to repeat a random phrase.")

    def check_challenge(self) -> bool:
        if not self.challenge:
            return False
        heard = self.engine.transcribe(self._reply, self.language) if len(self._reply) else ""
        self.challenge_passed = challenge_matches(self.challenge, heard)
        self.challenge = None
        self._reply = np.zeros(0, dtype=np.float32)
        passed = self.challenge_passed
        if not passed:
            self.risk.require_verification("Challenge phrase was not repeated correctly")
        self.event("success" if passed else "critical", "POLICY",
                   "Challenge phrase repeated correctly." if passed else "Challenge phrase FAILED.")
        return passed

    def close(self) -> None:
        self._window = self._speech = self._reply = np.zeros(0, dtype=np.float32)
