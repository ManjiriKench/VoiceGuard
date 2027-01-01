"""Server-side risk policy. The frontend's riskEngine.ts is the reference for scoring."""
from backend.app.risk import (
    SessionRisk,
    evaluate_risk,
    needs_verification,
)

CFO = {
    "claimed_caller": "Rajesh Kulkarni",
    "claimed_role": "Company CFO",
    "transaction_amount": 1_500_000,
    "transaction_purpose": "Urgent vendor payment",
    "caller_known": True,
    "urgency_claimed": True,
    "confidentiality_requested": True,
    "independent_verification_completed": False,
}


def test_cloned_cfo_call_is_high_and_paused():
    out = evaluate_risk(0.9, None, "usable", CFO)
    assert out["risk_level"] == "HIGH"
    assert out["recommended_action"] == "PAUSE_AND_ESCALATE"
    assert out["risk_index"] == 94  # 0.9*72 + 16 + 7 + 6


def test_silence_is_never_scored():
    out = evaluate_risk(None, None, "silent", CFO)
    assert out["risk_index"] is None
    assert out["risk_level"] == "INSUFFICIENT_EVIDENCE"
    assert out["recommended_action"] == "RECHECK_AUDIO_OR_VERIFY"


def test_large_payment_needs_verification_even_when_voice_sounds_genuine():
    context = {**CFO, "confidentiality_requested": False}
    out = evaluate_risk(0.02, None, "usable", context)
    assert out["risk_level"] == "VERIFY"
    assert out["recommended_action"] == "INDEPENDENT_VERIFICATION"


def test_small_ordinary_request_stays_low():
    context = {**CFO, "transaction_amount": 5_000, "urgency_claimed": False, "confidentiality_requested": False}
    assert evaluate_risk(0.1, None, "usable", context)["risk_level"] == "LOW"


def test_missing_speaker_match_is_not_treated_as_a_match():
    out = evaluate_risk(0.1, None, "usable", None)
    assert any("unavailable" in line for line in out["evidence"])


def test_needs_verification():
    assert needs_verification("HIGH", 100)
    assert needs_verification("INSUFFICIENT_EVIDENCE", 100)
    assert needs_verification("LOW", 500_000)
    assert not needs_verification("LOW", 499_999)


def _window(level_score):
    score, quality = level_score
    return evaluate_risk(score, None, quality, None)


def test_single_spike_does_not_raise_high():
    session = SessionRisk()
    for item in [(0.05, "usable"), (0.99, "usable"), (0.05, "usable")]:
        session.add(_window(item))
    # not escalated, but not waved through either
    assert session.verdict()["risk_level"] == "VERIFY"


def test_verdict_keeps_peak_sustained_risk_after_silence():
    session = SessionRisk()
    for item in [(0.99, "usable"), (0.99, "usable"), (None, "silent")]:
        session.add(_window(item))
    assert session.verdict()["risk_level"] == "HIGH"


def test_session_with_only_silence_is_insufficient():
    session = SessionRisk()
    session.add(_window((None, "silent")))
    assert session.verdict()["risk_level"] == "INSUFFICIENT_EVIDENCE"


def test_empty_session_is_insufficient():
    assert SessionRisk().verdict()["risk_level"] == "INSUFFICIENT_EVIDENCE"


def test_a_speaker_match_is_never_worded_as_reassurance():
    """Measured false matches are high, so a match must not read as proof of identity."""
    matched = evaluate_risk(0.05, 0.9, "usable", None)
    note = next(line for line in matched["evidence"] if "enrolled" in line)
    assert "not proof of identity" in note and "Consistent" not in note
