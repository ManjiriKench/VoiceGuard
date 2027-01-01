"""Authoritative risk policy: a port of frontend/src/services/riskEngine.ts, plus
the two rules the server adds (amount limit, sustained-window session verdict).

The risk index is an operational 0-100 score, NOT a fraud probability.
"""
from __future__ import annotations

import math

# Payments at or above this need independent verification whatever the voice score.
VERIFY_AMOUNT = 500_000

DEFAULT_THRESHOLDS = {"low_max": 34, "verify_max": 64, "high_min": 65}

_ORDER = {"INSUFFICIENT_EVIDENCE": 0, "LOW": 1, "VERIFY": 2, "HIGH": 3}
_ACTION = {
    "HIGH": "PAUSE_AND_ESCALATE",
    "VERIFY": "INDEPENDENT_VERIFICATION",
    "LOW": "NORMAL_APPROVAL_POLICY",
    "INSUFFICIENT_EVIDENCE": "RECHECK_AUDIO_OR_VERIFY",
}


def context_sensitivity(context: dict | None) -> str:
    if not context:
        return "LOW"
    amount = context.get("transaction_amount", 0)
    urgent = context.get("urgency_claimed", False)
    if amount >= 500_000 or (urgent and context.get("confidentiality_requested", False)):
        return "CRITICAL"
    if amount >= 100_000 or urgent or not context.get("caller_known", True):
        return "ELEVATED"
    return "LOW"


def needs_verification(risk_level: str, amount: float) -> bool:
    return risk_level != "LOW" or amount >= VERIFY_AMOUNT


def _inr(amount: float) -> str:
    digits = str(int(amount))
    head, tail = digits[:-3], digits[-3:]
    groups = []
    while head:
        groups.insert(0, head[-2:])
        head = head[:-2]
    return "₹" + ",".join(groups + [tail])


def evaluate_risk(
    synthetic_score: float | None,
    speaker_similarity: float | None,
    audio_quality: str,
    context: dict | None,
    thresholds: dict | None = None,
) -> dict:
    t = thresholds or DEFAULT_THRESHOLDS
    sensitivity = context_sensitivity(context)
    evidence: list[str] = []

    if audio_quality in ("silent", "insufficient_evidence") or synthetic_score is None:
        evidence.append("Insufficient usable speech evidence for reliable synthetic-speech scoring")
        if sensitivity != "LOW":
            evidence.append(f"Sensitive workflow context ({sensitivity}) — do not bypass verification")
        return _result(None, "INSUFFICIENT_EVIDENCE", sensitivity, evidence)

    score = synthetic_score * 72
    if synthetic_score >= 0.72:
        evidence.append(f"High synthetic speech score ({synthetic_score:.2f}) observed")
    elif synthetic_score >= 0.45:
        evidence.append(f"Moderate synthetic speech indicators ({synthetic_score:.2f}) observed")
    else:
        evidence.append(f"Low synthetic speech indicators ({synthetic_score:.2f}) — not proof of identity")

    if audio_quality == "noisy":
        score += 6
        evidence.append("Background noise detected — assessment reliability reduced")
    elif audio_quality == "low_speech":
        score += 4
        evidence.append("Limited speech activity in window")

    if speaker_similarity is None:
        evidence.append("Speaker identity verification unavailable — missing evidence not treated as match")
    elif speaker_similarity < 0.45:
        score += 18
        evidence.append(f"Weak speaker similarity ({speaker_similarity:.2f}) against enrolled reference")
    elif speaker_similarity < 0.68:
        score += 8
        evidence.append(f"Borderline speaker similarity ({speaker_similarity:.2f}) — verify caller")
    elif synthetic_score >= 0.65:
        evidence.append("Voice resembles the enrolled speaker but sounds synthetic — possible voice clone")
    else:
        evidence.append(f"No large difference from the enrolled voice ({speaker_similarity:.2f}): a weak check, "
                        "not proof of identity")

    amount = 0
    if context:
        amount = context.get("transaction_amount", 0)
        if amount >= 1_000_000:
            score += 16
            evidence.append(f"High-value transaction requested ({_inr(amount)})")
        elif amount >= 250_000:
            score += 10
            evidence.append(f"Elevated transaction amount ({_inr(amount)})")
        if context.get("urgency_claimed"):
            score += 7
            evidence.append("Urgency pressure reported in request context")
        if context.get("confidentiality_requested"):
            score += 6
            evidence.append("Confidentiality / bypass-channel request flagged")
        if not context.get("caller_known", True):
            score += 5
            evidence.append("Caller is not marked as a previously known contact")
        if context.get("independent_verification_completed"):
            score -= 12
            evidence.append("Independent verification recorded in workflow context")

    # floor(x + 0.5) matches JavaScript's Math.round
    index = max(0, min(100, math.floor(score + 0.5)))
    if index >= t["high_min"]:
        level = "HIGH"
    elif index > t["low_max"]:
        level = "VERIFY"
    else:
        level = "LOW"

    verified = bool(context and context.get("independent_verification_completed"))
    if level == "LOW" and amount >= VERIFY_AMOUNT and not verified:
        level = "VERIFY"
        evidence.append("Amount above the policy limit — verification required whatever the voice score")

    return _result(index, level, sensitivity, evidence)


def _result(index, level, sensitivity, evidence) -> dict:
    return {
        "risk_index": index,
        "risk_level": level,
        "recommended_action": _ACTION[level],
        "context_sensitivity": sensitivity,
        "evidence": evidence,
    }


class SessionRisk:
    """Verdict for a whole call: the worst sustained risk seen.

    HIGH needs two consecutive HIGH windows (a lone spike only asks for
    verification), and trailing silence does not clear an earlier warning.
    """

    def __init__(self) -> None:
        self._previous: dict | None = None
        self._peak: dict | None = None
        self._scored: dict | None = None
        self._failed: list[str] = []

    def require_verification(self, reason: str) -> None:
        """A failed check needs verification however genuine the voice sounds."""
        self._failed.append(reason)

    def _apply_failed(self, result: dict) -> dict:
        if not self._failed:
            return result
        if _ORDER[result["risk_level"]] < _ORDER["VERIFY"]:
            result = {**result, "risk_level": "VERIFY", "recommended_action": _ACTION["VERIFY"]}
        return {**result, "evidence": [*dict.fromkeys(self._failed), *result["evidence"]]}

    def add(self, window: dict) -> dict:
        """Record a window and return the sustained level it supports."""
        sustained = window
        previous = self._previous
        if window["risk_level"] == "HIGH" and (previous is None or previous["risk_level"] != "HIGH"):
            sustained = {**window, "risk_level": "VERIFY", "recommended_action": _ACTION["VERIFY"]}
        self._previous = window

        if sustained["risk_level"] != "INSUFFICIENT_EVIDENCE":
            if self._peak is None or _rank(sustained) > _rank(self._peak):
                self._peak = sustained
        elif self._scored is None:
            self._scored = sustained
        return self._apply_failed(sustained)

    def verdict(self) -> dict:
        worst = self._peak or self._scored or evaluate_risk(None, None, "insufficient_evidence", None)
        return self._apply_failed(worst)


def _rank(window: dict) -> tuple[int, int]:
    return _ORDER[window["risk_level"]], window["risk_index"] or 0
