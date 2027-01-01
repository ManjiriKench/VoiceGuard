import json

import numpy as np
import pytest

from .conftest import login, pcm, wav

CFO = {
    "claimed_caller": "Rajesh Kulkarni", "claimed_role": "Company CFO",
    "transaction_amount": 1_500_000, "transaction_purpose": "Urgent vendor payment",
    "caller_known": True, "urgency_claimed": True, "confidentiality_requested": True,
    "independent_verification_completed": False,
}


def analyze(client, headers, kind, context=CFO, seconds=4.0):
    data = {"language": "en"}
    if context:
        data["context"] = json.dumps(context)
    return client.post("/api/audio/analyze", headers=headers, data=data,
                       files={"file": ("call.wav", wav(kind, seconds), "audio/wav")})


def flagged_transaction(client, headers):
    """A cloned-voice upload saved to history creates a paused payment."""
    session_id = analyze(client, headers, "fake").json()["session_id"]
    saved = client.post(f"/api/sessions/{session_id}/save", headers=headers)
    assert saved.status_code == 200, saved.text
    return saved.json()["transaction"]


# ---- contract ------------------------------------------------------------

def test_health_needs_no_login(client):
    body = client.get("/health").json()
    assert body["status"] == "ok" and body["model_loaded"] is True and body["model_version"]


@pytest.mark.parametrize("path", ["/api/sessions", "/api/incidents", "/api/transactions", "/api/analytics"])
def test_data_endpoints_reject_anonymous(client, path):
    assert client.get(path).status_code == 401


def test_wrong_password_and_forged_token_are_rejected(client):
    assert client.post("/api/auth/login",
                       json={"email": "admin@voiceguard.demo", "password": "nope"}).status_code == 401
    assert client.get("/api/sessions", headers={"Authorization": "Bearer a.b.c"}).status_code == 401


def test_analyze_cloned_voice_matches_contract(client):
    body = analyze(client, login(client), "fake").json()
    for key in ("session_id", "sequence", "model_version", "audio_quality", "synthetic_score",
                "speaker_similarity", "risk_index", "risk_level", "evidence",
                "recommended_action", "analysis_latency_ms", "timestamp", "segments"):
        assert key in body
    assert body["risk_level"] == "HIGH"
    assert body["segments"][0]["synthetic_score"] > 0.9


def test_silent_upload_is_insufficient_not_forced(client):
    body = analyze(client, login(client), "silent").json()
    assert body["risk_level"] == "INSUFFICIENT_EVIDENCE"
    assert body["synthetic_score"] is None and body["risk_index"] is None


# ---- upload hardening ------------------------------------------------------

def test_renamed_text_file_is_rejected_without_a_stack_trace(client):
    response = client.post("/api/audio/analyze", headers=login(client),
                           files={"file": ("x.wav", b"hello world " * 500, "audio/wav")})
    assert response.status_code == 415
    assert "Traceback" not in response.text


def test_oversized_upload_is_rejected(client):
    blob = b"RIFF\x00\x00\x00\x00WAVE" + b"\x00" * (25 * 1024 * 1024 + 1)
    response = client.post("/api/audio/analyze", headers=login(client),
                           files={"file": ("big.wav", blob, "audio/wav")})
    assert response.status_code == 413


def test_bad_context_json_is_a_client_error(client):
    response = client.post("/api/audio/analyze", headers=login(client), data={"context": "{oops"},
                           files={"file": ("c.wav", wav("real"), "audio/wav")})
    assert response.status_code == 422


def test_login_is_rate_limited(client):
    body = {"email": "admin@voiceguard.demo", "password": "guess"}
    codes = [client.post("/api/auth/login", json=body).status_code for _ in range(15)]
    assert 429 in codes


def test_uploaded_audio_is_never_written_to_disk(client, tmp_path):
    analyze(client, login(client), "fake")
    stored = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert stored, "database should exist"
    assert not any(p.read_bytes()[:4] == b"RIFF" for p in stored)


# ---- the payment lock ------------------------------------------------------

def test_flagged_call_creates_incident_and_paused_payment(client):
    headers = login(client)
    tx = flagged_transaction(client, headers)
    assert tx["status"] == "PAUSED" and tx["amount"] == 1_500_000
    incidents = client.get("/api/incidents", headers=headers).json()
    assert incidents[0]["transaction_id"] == tx["id"]


def test_direct_approve_is_refused_until_verified(client):
    headers = login(client)
    tx = flagged_transaction(client, headers)
    blocked = client.post(f"/api/transactions/{tx['id']}/approve", headers=headers)
    assert blocked.status_code == 409

    verified = client.post(f"/api/transactions/{tx['id']}/verify", headers=headers,
                           json={"method": "Callback to registered directory number", "notes": "Spoke to CFO"})
    assert verified.json()["status"] == "VERIFIED"
    approved = client.post(f"/api/transactions/{tx['id']}/approve", headers=headers)
    assert approved.json()["status"] == "APPROVED_SIMULATED"


def test_verification_requires_notes(client):
    headers = login(client)
    tx = flagged_transaction(client, headers)
    response = client.post(f"/api/transactions/{tx['id']}/verify", headers=headers,
                           json={"method": "call", "notes": "  "})
    assert response.status_code == 422


def test_client_cannot_declare_a_large_payment_safe(client):
    headers = login(client)
    tx = client.post("/api/transactions", headers=headers, json={
        "claimed_caller": "X", "claimed_role": "CFO", "beneficiary": "Acme", "purpose": "p",
        "amount": 2_000_000, "risk_level": "LOW", "status": "ALLOWED"}).json()
    assert tx["status"] == "PAUSED"
    assert client.post(f"/api/transactions/{tx['id']}/approve", headers=headers).status_code == 409


def test_client_cannot_mark_verification_done_in_the_context(client):
    headers = login(client)
    body = analyze(client, headers, "fake", {**CFO, "independent_verification_completed": True}).json()
    assert body["risk_index"] == 97  # 85 if the checkbox were believed


def test_rejected_payment_cannot_be_revived(client):
    headers = login(client)
    tx = flagged_transaction(client, headers)
    client.post(f"/api/transactions/{tx['id']}/reject", headers=headers)
    again = client.post(f"/api/transactions/{tx['id']}/verify", headers=headers,
                        json={"method": "call", "notes": "ok"})
    assert again.status_code == 409


def test_roles_are_enforced_on_the_server(client):
    user, analyst, admin = login(client), login(client, "analyst"), login(client, "admin")
    flagged_transaction(client, user)
    incident = client.get("/api/incidents", headers=user).json()[0]
    patch = {"status": "RESOLVED", "resolution_notes": "false alarm"}
    assert client.patch(f"/api/incidents/{incident['id']}", headers=user, json=patch).status_code == 403
    assert client.patch(f"/api/incidents/{incident['id']}", headers=analyst, json=patch).status_code == 200
    assert client.put("/api/settings", headers=analyst, json={"thresholds": {}}).status_code == 403
    assert client.get("/api/audit", headers=user).status_code == 403
    assert client.get("/api/audit", headers=admin).status_code == 200


def test_editing_the_audit_log_is_detected(client):
    admin = login(client, "admin")
    flagged_transaction(client, admin)
    assert client.get("/api/audit", headers=admin).json()["chain_intact"] is True
    client.app.state.db.execute("UPDATE audit SET detail = 'nothing happened' WHERE seq = 1")
    assert client.get("/api/audit", headers=admin).json()["chain_intact"] is False


# ---- speakers ----------------------------------------------------------------

def test_enrolled_speaker_is_compared_with_the_claimed_caller(client):
    admin = login(client, "admin")
    form = {"name": "Rajesh Kulkarni", "role": "CFO", "department": "Finance", "language": "en",
            "consent": "true"}
    created = client.post("/api/speakers", headers=admin, data=form,
                          files={"file": ("ref.wav", wav("real", 8), "audio/wav")})
    assert created.status_code == 200, created.text
    assert "embedding" not in created.json()
    body = analyze(client, admin, "real").json()
    assert body["speaker_similarity"] is not None and body["speaker_similarity"] > 0.68
    client.delete(f"/api/speakers/{created.json()['id']}", headers=admin)
    assert analyze(client, admin, "real").json()["speaker_similarity"] is None


def test_enrolment_without_consent_is_refused(client):
    response = client.post("/api/speakers", headers=login(client, "admin"),
                           data={"name": "A", "consent": "false"},
                           files={"file": ("ref.wav", wav("real", 5), "audio/wav")})
    assert response.status_code == 422


# ---- live stream ---------------------------------------------------------------

def stream(ws, kind, seconds, chunk=0.5):
    """Send audio the way the browser does and collect the replies it triggers."""
    for _ in range(int(seconds / chunk)):
        ws.send_bytes((pcm(kind, chunk) * 32767).astype(np.int16).tobytes())


def drain(ws):
    ws.send_text(json.dumps({"type": "flush"}))
    messages = []
    while True:
        message = ws.receive_json()
        if message.get("type") == "flushed":
            return messages
        if message.get("type") is None:
            messages.append(message)


def start_session(client, headers, context=CFO):
    response = client.post("/api/sessions", headers=headers, json={
        "source_label": "Live microphone", "language": "en", "context": context})
    assert response.status_code == 200, response.text
    return response.json()["id"]


def test_live_clone_raises_high_and_survives_trailing_silence(client):
    headers = login(client)
    session_id = start_session(client, headers)
    token = headers["Authorization"].split()[1]
    with client.websocket_connect(f"/ws/sessions/{session_id}") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": token}))
        stream(ws, "fake", 8)
        results = drain(ws)
        assert results[0]["risk_level"] == "INSUFFICIENT_EVIDENCE"  # still buffering
        assert results[-1]["risk_level"] == "HIGH"
        stream(ws, "silent", 8)
        assert drain(ws)[-1]["risk_level"] == "INSUFFICIENT_EVIDENCE"

    ended = client.post(f"/api/sessions/{session_id}/end", headers=headers, json={"save": True}).json()
    assert ended["session"]["risk_level"] == "HIGH"
    assert ended["transaction"]["status"] == "PAUSED"
    assert ended["session"]["audio_retained"] is False
    assert session_id not in client.app.state.live


def test_websocket_refuses_a_missing_token(client):
    headers = login(client)
    session_id = start_session(client, headers)
    with client.websocket_connect(f"/ws/sessions/{session_id}") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": "nope"}))
        assert ws.receive()["type"] == "websocket.close"


def test_urgency_heard_in_speech_raises_the_context(client, engine):
    engine.heard = "this is urgent please do not tell anyone, send 15 lakh now"
    headers = login(client)
    calm = {**CFO, "transaction_amount": 0, "urgency_claimed": False, "confidentiality_requested": False}
    session_id = start_session(client, headers, calm)
    with client.websocket_connect(f"/ws/sessions/{session_id}") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": headers["Authorization"].split()[1]}))
        stream(ws, "real", 14)
        drain(ws)
        stream(ws, "real", 3)
        results = drain(ws)
    evidence = " ".join(results[-1]["evidence"])
    assert "Urgency" in evidence and "Confidentiality" in evidence and "15,00,000" in evidence
    ended = client.post(f"/api/sessions/{session_id}/end", headers=headers, json={"save": True}).json()
    assert "urgent please" not in json.dumps(ended), "transcripts must not be stored"


def test_challenge_phrase(client, engine):
    headers = login(client)
    session_id = start_session(client, headers)
    with client.websocket_connect(f"/ws/sessions/{session_id}") as ws:
        ws.send_text(json.dumps({"type": "auth", "token": headers["Authorization"].split()[1]}))
        stream(ws, "real", 1)
        phrase = client.post(f"/api/sessions/{session_id}/challenge", headers=headers).json()["phrase"]
        engine.heard = phrase
        stream(ws, "real", 6)
        ws.send_text(json.dumps({"type": "check_challenge"}))
        while (message := ws.receive_json()).get("type") != "challenge":
            pass
        assert message["passed"] is True


def test_blank_env_values_from_the_example_file_fall_back_to_defaults(monkeypatch, tmp_path):
    from backend.app import settings as module

    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("VG_DATA_DIR", "")
    assert module.Settings.from_env().data_dir == tmp_path / "backend" / "data"


def test_failed_challenge_requires_verification_even_when_the_voice_sounds_real(client):
    headers = login(client)
    token = headers["Authorization"].split()[1]
    session_id = client.post("/api/sessions", json={"source_label": "call"}, headers=headers).json()["id"]
    client.post(f"/api/sessions/{session_id}/challenge", headers=headers)

    with client.websocket_connect(f"/ws/sessions/{session_id}") as socket:
        socket.send_json({"type": "auth", "token": token})
        samples = (pcm("real", 4.0) * 32767).astype("int16")
        for start in range(0, len(samples), 4000):
            socket.send_bytes(samples[start : start + 4000].tobytes())
        socket.send_json({"type": "flush"})
        while socket.receive_json().get("type") != "flushed":
            pass
        socket.send_json({"type": "check_challenge"})  # the fake engine hears nothing
        assert socket.receive_json() == {"type": "challenge", "passed": False}

    saved = client.post(f"/api/sessions/{session_id}/end", json={"save": True}, headers=headers).json()
    assert saved["session"]["risk_level"] == "VERIFY"
    assert saved["session"]["latest_synthetic_score"] is not None
    assert "Challenge phrase" in saved["session"]["evidence"][0]
    assert saved["incident"]["risk_level"] == "VERIFY"


def test_enrolment_needs_enough_speech_to_be_reliable(client):
    response = client.post("/api/speakers", headers=login(client, "admin"),
                           data={"name": "A", "consent": "true"},
                           files={"file": ("ref.wav", wav("real", 4), "audio/wav")})
    assert response.status_code == 422


def test_live_speaker_match_waits_for_a_full_window(client):
    admin = login(client, "admin")
    client.post("/api/speakers", headers=admin, data={"name": "Rahul Mehta", "consent": "true"},
                files={"file": ("ref.wav", wav("real", 8), "audio/wav")})
    context = {"claimed_caller": "Rahul Mehta", "claimed_role": "CFO"}
    session_id = client.post("/api/sessions", json={"context": context}, headers=admin).json()["id"]
    windows = []
    with client.websocket_connect(f"/ws/sessions/{session_id}") as socket:
        socket.send_json({"type": "auth", "token": admin["Authorization"].split()[1]})
        stream(socket, "real", 6)
        socket.send_json({"type": "flush"})
        while (message := socket.receive_json()).get("type") != "flushed":
            windows.append(message)
    early = [w["speaker_similarity"] for w in windows if w["window_end_sec"] < 4]
    full = [w["speaker_similarity"] for w in windows if w["window_end_sec"] >= 4]
    assert early and full and set(early) == {None} and None not in full
